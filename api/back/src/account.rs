//! Contas do Tennos Path: entrar por link mágico no e-mail e guardar o progresso.
//!
//! Nada aqui tem a ver com a conta Warframe: o site nunca pede login ou senha do jogo.
//! Tokens (link e sessão) só existem no banco como hash SHA-256.

use axum::{
    Json,
    extract::{FromRequestParts, State},
    http::{HeaderMap, HeaderValue, StatusCode, header, request::Parts},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::{
    mail::Mail,
    routes::{ApiError, ApiResult, AppState},
};

pub const COOKIE: &str = "tp_session";
/// O link vale por 15 minutos e uma vez só.
const LINK_MINUTES: i32 = 15;
/// Sessão some depois de 180 dias sem uso.
const SESSION_DAYS: i32 = 180;
/// Pedidos de link por e-mail a cada 15 minutos, e por IP a cada hora.
const PER_EMAIL: i64 = 3;
const PER_IP: i64 = 10;
/// O progresso de alguém com tudo marcado fica bem abaixo disso.
pub const MAX_PROGRESS_BYTES: usize = 1024 * 1024;

fn new_token() -> String {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).expect("gerador de números aleatórios do sistema");
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn hash(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

/// Validação simples: o e-mail de verdade é confirmado pelo próprio link.
pub fn normalize_email(raw: &str) -> Option<String> {
    let email = raw.trim().to_lowercase();
    let (local, domain) = email.split_once('@')?;
    let ok = email.len() <= 254
        && !local.is_empty()
        && local.len() <= 64
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
        && !domain.contains('@')
        && email.chars().all(|c| c.is_ascii_graphic() || !c.is_ascii())
        && !email
            .chars()
            .any(|c| c.is_control() || "<>()[],;:\\\"".contains(c));
    ok.then_some(email)
}

fn too_many() -> ApiError {
    ApiError(
        StatusCode::TOO_MANY_REQUESTS,
        "muitos pedidos de link: espere alguns minutos".into(),
    )
}

// ---------- pedir o link ----------

#[derive(Deserialize)]
pub struct LoginRequest {
    email: String,
    lang: Option<String>,
}

/// `POST /api/auth/login`: manda o link. Responde igual exista a conta ou não.
pub async fn request_login(
    State(s): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<LoginRequest>,
) -> ApiResult<StatusCode> {
    let email = normalize_email(&req.email)
        .ok_or_else(|| ApiError(StatusCode::BAD_REQUEST, "e-mail inválido".into()))?;
    // o nginx da frente põe o IP de quem pediu; sem ele (dev) não há limite por IP
    let ip = headers
        .get("x-real-ip")
        .and_then(|v| v.to_str().ok())
        .filter(|v| !v.is_empty())
        .map(str::to_owned);

    sqlx::query("DELETE FROM login_tokens WHERE expires_at < now() - interval '1 day'")
        .execute(&s.pool)
        .await?;
    let (by_email, by_ip): (i64, i64) = sqlx::query_as(concat!(
        "SELECT count(*) FILTER (WHERE email = $1 AND created_at > now() - interval '15 minutes'),",
        " count(*) FILTER (WHERE $2::text IS NOT NULL AND ip = $2 AND created_at > now() - interval '1 hour')",
        " FROM login_tokens"
    ))
    .bind(&email)
    .bind(&ip)
    .fetch_one(&s.pool)
    .await?;
    if by_email >= PER_EMAIL || by_ip >= PER_IP {
        return Err(too_many());
    }

    let token = new_token();
    sqlx::query(concat!(
        "INSERT INTO login_tokens (token_hash, email, ip, expires_at)",
        " VALUES ($1, $2, $3, now() + make_interval(mins => $4))"
    ))
    .bind(hash(&token))
    .bind(&email)
    .bind(&ip)
    .bind(LINK_MINUTES)
    .execute(&s.pool)
    .await?;

    let mail = login_mail(
        &email,
        &s.public_url,
        &token,
        req.lang.as_deref() == Some("pt"),
    );
    if let Err(e) = s.mailer.send(mail).await {
        tracing::error!(error = %e, "não deu para mandar o link");
        return Err(ApiError(
            StatusCode::BAD_GATEWAY,
            "não deu para mandar o e-mail agora".into(),
        ));
    }
    Ok(StatusCode::NO_CONTENT)
}

/// HTML do e-mail, com o visual do site. Os textos entram já escapados.
const LOGIN_HTML: &str = include_str!("../templates/login.html");

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn login_mail(to: &str, site: &str, token: &str, pt: bool) -> Mail {
    let link = format!("{site}/login?token={token}");
    let [subject, title, intro, button, fallback, outro, footer] = if pt {
        [
            "Seu link para entrar no Tennos Path",
            "Entrar no Tennos Path",
            "Clique no botão para entrar no Tennos Path neste aparelho. O link vale por 15 minutos e só uma vez.",
            "Entrar",
            "Se o botão não funcionar, copie este endereço no navegador:",
            "Se não foi você que pediu, ignore este e-mail. O Tennos Path nunca pede o login nem a senha da sua conta Warframe.",
            "Projeto de fã, sem vínculo com a Digital Extremes. Warframe e suas imagens pertencem à Digital Extremes.",
        ]
    } else {
        [
            "Your link to sign in to Tennos Path",
            "Sign in to Tennos Path",
            "Click the button to sign in to Tennos Path on this device. The link works once, for 15 minutes.",
            "Sign in",
            "If the button does not work, paste this address into your browser:",
            "If you did not ask for it, ignore this email. Tennos Path never asks for your Warframe account login or password.",
            "Fan project, not affiliated with Digital Extremes. Warframe and its images belong to Digital Extremes.",
        ]
    };
    let mut html = LOGIN_HTML.to_string();
    for (key, value) in [
        ("lang", if pt { "pt-BR" } else { "en" }),
        ("subject", subject),
        ("title", title),
        ("intro", intro),
        ("button", button),
        ("fallback", fallback),
        ("outro", outro),
        ("footer", footer),
        ("link", &link),
        ("site", site),
    ] {
        html = html.replace(&format!("{{{{{key}}}}}"), &escape(value));
    }
    Mail {
        to: to.into(),
        subject: subject.into(),
        text: format!("{title}\n\n{intro}\n\n{link}\n\n{outro}\n\n{footer}\n"),
        html,
    }
}

// ---------- confirmar o link ----------

#[derive(Deserialize)]
pub struct VerifyRequest {
    token: String,
}

/// `POST /api/auth/verify`: troca o token do link por uma sessão (cookie).
pub async fn verify(
    State(s): State<AppState>,
    Json(req): Json<VerifyRequest>,
) -> ApiResult<Response> {
    let invalid = || {
        ApiError(
            StatusCode::BAD_REQUEST,
            "link inválido ou vencido: peça outro".into(),
        )
    };
    if req.token.len() != 64 {
        return Err(invalid());
    }
    let email: Option<String> = sqlx::query_scalar(
        "DELETE FROM login_tokens WHERE token_hash = $1 AND expires_at > now() RETURNING email",
    )
    .bind(hash(&req.token))
    .fetch_optional(&s.pool)
    .await?;
    let email = email.ok_or_else(invalid)?;

    let account_id: i64 = sqlx::query_scalar(concat!(
        "INSERT INTO accounts (email) VALUES ($1)",
        " ON CONFLICT (email) DO UPDATE SET last_login_at = now() RETURNING id"
    ))
    .bind(&email)
    .fetch_one(&s.pool)
    .await?;

    sqlx::query("DELETE FROM sessions WHERE expires_at < now()")
        .execute(&s.pool)
        .await?;
    let session = new_token();
    sqlx::query(concat!(
        "INSERT INTO sessions (token_hash, account_id, expires_at)",
        " VALUES ($1, $2, now() + make_interval(days => $3))"
    ))
    .bind(hash(&session))
    .bind(account_id)
    .bind(SESSION_DAYS)
    .execute(&s.pool)
    .await?;

    let cookie = format!(
        "{COOKIE}={session}; Path=/api; HttpOnly; SameSite=Lax; Max-Age={}{}",
        SESSION_DAYS as i64 * 86_400,
        if s.public_url.starts_with("https://") {
            "; Secure"
        } else {
            ""
        }
    );
    Ok(with_cookie(Json(json!({ "email": email })), &cookie))
}

fn with_cookie(body: impl IntoResponse, cookie: &str) -> Response {
    let mut res = body.into_response();
    res.headers_mut().insert(
        header::SET_COOKIE,
        HeaderValue::from_str(cookie).expect("cookie é ASCII"),
    );
    res
}

fn clear_cookie() -> String {
    format!("{COOKIE}=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0")
}

// ---------- sessão ----------

/// Quem está logado. Sem cookie válido a rota responde 401.
pub struct Session {
    pub account_id: i64,
    pub email: String,
}

fn session_cookie(headers: &HeaderMap) -> Option<&str> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .find_map(|pair| pair.trim().strip_prefix(COOKIE)?.strip_prefix('='))
        .filter(|v| v.len() == 64)
}

impl FromRequestParts<AppState> for Session {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, s: &AppState) -> Result<Self, ApiError> {
        let unauthorized = || ApiError(StatusCode::UNAUTHORIZED, "entre na sua conta".into());
        let token_hash = hash(session_cookie(&parts.headers).ok_or_else(unauthorized)?);
        let found: Option<(i64, String)> = sqlx::query_as(concat!(
            "SELECT a.id, a.email FROM sessions s JOIN accounts a ON a.id = s.account_id",
            " WHERE s.token_hash = $1 AND s.expires_at > now()"
        ))
        .bind(&token_hash)
        .fetch_optional(&s.pool)
        .await?;
        let (account_id, email) = found.ok_or_else(unauthorized)?;
        // renova no máximo uma vez por dia, para não gravar a cada requisição
        sqlx::query(concat!(
            "UPDATE sessions SET last_seen_at = now(), expires_at = now() + make_interval(days => $2)",
            " WHERE token_hash = $1 AND last_seen_at < now() - interval '1 day'"
        ))
        .bind(&token_hash)
        .bind(SESSION_DAYS)
        .execute(&s.pool)
        .await?;
        Ok(Session { account_id, email })
    }
}

/// `GET /api/auth/me`
pub async fn me(session: Session) -> Json<Value> {
    Json(json!({ "email": session.email }))
}

/// `POST /api/auth/logout`: encerra só esta sessão. Sem sessão também dá certo.
pub async fn logout(State(s): State<AppState>, headers: HeaderMap) -> ApiResult<Response> {
    if let Some(token) = session_cookie(&headers) {
        sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
            .bind(hash(token))
            .execute(&s.pool)
            .await?;
    }
    Ok(with_cookie(StatusCode::NO_CONTENT, &clear_cookie()))
}

/// `DELETE /api/account`: apaga a conta, o progresso guardado e todas as sessões.
pub async fn delete_account(State(s): State<AppState>, session: Session) -> ApiResult<Response> {
    sqlx::query("DELETE FROM accounts WHERE id = $1")
        .bind(session.account_id)
        .execute(&s.pool)
        .await?;
    sqlx::query("DELETE FROM login_tokens WHERE email = $1")
        .bind(&session.email)
        .execute(&s.pool)
        .await?;
    Ok(with_cookie(StatusCode::NO_CONTENT, &clear_cookie()))
}

// ---------- progresso ----------

/// `GET /api/progress`: `{data, revision}`; sem nada salvo, `data` é null e `revision` 0.
pub async fn get_progress(State(s): State<AppState>, session: Session) -> ApiResult<Json<Value>> {
    Ok(Json(current(&s, session.account_id).await?))
}

async fn current(s: &AppState, account_id: i64) -> Result<Value, sqlx::Error> {
    let row: Option<(Value, i64)> =
        sqlx::query_as("SELECT data, revision FROM progress WHERE account_id = $1")
            .bind(account_id)
            .fetch_optional(&s.pool)
            .await?;
    let (data, revision) = row.unwrap_or((Value::Null, 0));
    Ok(json!({ "data": data, "revision": revision }))
}

#[derive(Deserialize)]
pub struct SaveProgress {
    data: Value,
    /// A revisão que o dispositivo viu por último.
    revision: i64,
}

/// `PUT /api/progress`: salva se ninguém salvou desde `revision`; se alguém salvou,
/// responde 409 com o que está no servidor para o site juntar e tentar de novo.
pub async fn put_progress(
    State(s): State<AppState>,
    session: Session,
    Json(req): Json<SaveProgress>,
) -> ApiResult<Response> {
    let valid = req.data.get("version") == Some(&json!(1))
        && req.data.get("items").is_some_and(Value::is_object)
        && req.data.get("mods").is_some_and(Value::is_object);
    if !valid {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "progresso inválido".into(),
        ));
    }
    let saved: Option<i64> = if req.revision == 0 {
        sqlx::query_scalar(concat!(
            "INSERT INTO progress (account_id, data, revision) VALUES ($1, $2, 1)",
            " ON CONFLICT (account_id) DO NOTHING RETURNING revision"
        ))
        .bind(session.account_id)
        .bind(&req.data)
        .fetch_optional(&s.pool)
        .await?
    } else {
        sqlx::query_scalar(concat!(
            "UPDATE progress SET data = $2, revision = revision + 1, updated_at = now()",
            " WHERE account_id = $1 AND revision = $3 RETURNING revision"
        ))
        .bind(session.account_id)
        .bind(&req.data)
        .bind(req.revision)
        .fetch_optional(&s.pool)
        .await?
    };
    Ok(match saved {
        Some(revision) => Json(json!({ "revision": revision })).into_response(),
        None => (
            StatusCode::CONFLICT,
            Json(current(&s, session.account_id).await?),
        )
            .into_response(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn emails() {
        assert_eq!(
            normalize_email("  Tenno@Exemplo.COM "),
            Some("tenno@exemplo.com".into())
        );
        assert_eq!(
            normalize_email("a.b+wf@sub.exemplo.com.br"),
            Some("a.b+wf@sub.exemplo.com.br".into())
        );
        for bad in [
            "",
            "sem-arroba",
            "@exemplo.com",
            "a@exemplo",
            "a@.com",
            "a@b.com.",
            "a b@c.com",
            "a@b@c.com",
            "<a>@b.com",
        ] {
            assert_eq!(normalize_email(bad), None, "{bad}");
        }
    }

    #[test]
    fn cookie_da_sessao() {
        let token = "a".repeat(64);
        let mut h = HeaderMap::new();
        h.insert(
            header::COOKIE,
            HeaderValue::from_str(&format!("x=1; {COOKIE}={token}; y=2")).unwrap(),
        );
        assert_eq!(session_cookie(&h), Some(token.as_str()));
        h.insert(header::COOKIE, HeaderValue::from_static("tp_session=curto"));
        assert_eq!(session_cookie(&h), None);
    }

    #[test]
    fn tokens_sao_unicos_e_o_hash_nao_e_o_token() {
        let (a, b) = (new_token(), new_token());
        assert_ne!(a, b);
        assert_eq!(a.len(), 64);
        assert_eq!(hash(&a).len(), 32);
    }

    #[test]
    fn email_no_idioma_de_quem_pediu_com_o_visual_do_site() {
        let pt = login_mail("a@b.com", "http://x", "1", true);
        assert!(pt.subject.contains("entrar") && pt.text.contains("http://x/login?token=1"));
        assert!(pt.html.contains(r#"<html lang="pt-BR">"#));
        assert!(pt.html.contains(r#"href="http://x/login?token=1""#));
        assert!(
            pt.html
                .contains(r#"src="http://x/brand/apple-touch-icon.png""#)
        );
        assert!(pt.html.contains("#d6b46c"), "dourado do site");
        assert!(!pt.html.contains("{{"), "sobrou marcador sem trocar");
        let en = login_mail("a@b.com", "l", "t", false);
        assert!(en.text.contains("never asks for your Warframe"));
        assert!(en.html.contains("Fan project, not affiliated"));
    }

    #[test]
    fn escapa_o_html() {
        assert_eq!(
            escape(r#"<a href="x">&</a>"#),
            "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;"
        );
    }
}
