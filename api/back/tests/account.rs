//! Contas: link mágico, sessão por cookie e progresso com revisão. Postgres real, e-mail na memória.

use std::sync::Arc;

use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header},
};
use buildsframe_api::{
    catalog::Catalog,
    db,
    mail::MemoryMailer,
    routes::{AppState, router},
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::{
    PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};
use tower::ServiceExt;

struct Site {
    app: Router,
    pool: PgPool,
    mailer: Arc<MemoryMailer>,
}

async fn site(opts: PgConnectOptions, mailer: MemoryMailer, public_url: &str) -> Site {
    let pool = db::connect_with(opts).await.unwrap();
    let mailer = Arc::new(mailer);
    let app = router(AppState {
        pool: pool.clone(),
        catalog: Arc::new(Catalog::new("http://127.0.0.1:9")),
        mailer: mailer.clone(),
        public_url: public_url.into(),
    });
    Site { app, pool, mailer }
}

struct Reply {
    status: StatusCode,
    body: Value,
    cookie: Option<String>,
}

async fn call(
    app: &Router,
    method: &str,
    uri: &str,
    cookie: Option<&str>,
    body: Option<Value>,
    ip: Option<&str>,
) -> Reply {
    let mut req = Request::builder()
        .method(method)
        .uri(uri)
        .header(header::CONTENT_TYPE, "application/json");
    if let Some(c) = cookie {
        req = req.header(header::COOKIE, c);
    }
    if let Some(ip) = ip {
        req = req.header("x-real-ip", ip);
    }
    let req = req
        .body(body.map_or(Body::empty(), |b| Body::from(b.to_string())))
        .unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let cookie = res
        .headers()
        .get(header::SET_COOKIE)
        .map(|v| v.to_str().unwrap().to_string());
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    Reply {
        status,
        body: serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        cookie,
    }
}

/// Token do último link enviado.
fn last_token(site: &Site) -> String {
    let sent = site.mailer.sent.lock().unwrap();
    let text = &sent.last().expect("nenhum e-mail").text;
    let at = text.find("token=").unwrap() + 6;
    text[at..at + 64].to_string()
}

/// Pede o link, confirma e devolve o cookie `tp_session=...`.
async fn sign_in(site: &Site, email: &str) -> String {
    let r = call(
        &site.app,
        "POST",
        "/api/auth/login",
        None,
        Some(json!({ "email": email })),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    let r = call(
        &site.app,
        "POST",
        "/api/auth/verify",
        None,
        Some(json!({ "token": last_token(site) })),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::OK);
    r.cookie.unwrap().split(';').next().unwrap().to_string()
}

fn progress(items: Value) -> Value {
    json!({ "version": 1, "mr": null, "items": items, "mods": {}, "parts": {}, "nodes": {}, "steel": {}, "intrinsics": {}, "updated_at": null })
}

#[sqlx::test(migrations = false)]
async fn link_magico_cria_a_conta_e_a_sessao(_: PgPoolOptions, opts: PgConnectOptions) {
    let site = site(opts, MemoryMailer::default(), "http://localhost:5173").await;
    let r = call(
        &site.app,
        "POST",
        "/api/auth/login",
        None,
        Some(json!({ "email": " Tenno@Exemplo.com ", "lang": "pt" })),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    {
        let sent = site.mailer.sent.lock().unwrap();
        assert_eq!(sent.len(), 1);
        assert_eq!(sent[0].to, "tenno@exemplo.com");
        assert!(sent[0].subject.contains("Tennos Path"));
        assert!(sent[0].text.contains("http://localhost:5173/login?token="));
        assert!(sent[0].text.contains("senha da sua conta Warframe"));
    }
    let token = last_token(&site);
    // o banco só tem o hash SHA-256 do token
    let stored: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM app.login_tokens WHERE token_hash = sha256(convert_to($1, 'UTF8'))",
    )
    .bind(&token)
    .fetch_one(&site.pool)
    .await
    .unwrap();
    assert_eq!(stored, 1);

    let r = call(
        &site.app,
        "POST",
        "/api/auth/verify",
        None,
        Some(json!({ "token": token })),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["email"], "tenno@exemplo.com");
    let set = r.cookie.unwrap();
    assert!(set.contains("HttpOnly") && set.contains("SameSite=Lax") && set.contains("Path=/api"));
    assert!(!set.contains("Secure"), "http em dev: sem Secure");
    let cookie = set.split(';').next().unwrap();

    let r = call(&site.app, "GET", "/api/auth/me", Some(cookie), None, None).await;
    assert_eq!(
        (r.status, r.body["email"].as_str()),
        (StatusCode::OK, Some("tenno@exemplo.com"))
    );

    // o mesmo link não vale de novo
    let r = call(
        &site.app,
        "POST",
        "/api/auth/verify",
        None,
        Some(json!({ "token": token })),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);

    // entrar de novo usa a mesma conta
    sign_in(&site, "tenno@exemplo.com").await;
    let accounts: i64 = sqlx::query_scalar("SELECT count(*) FROM app.accounts")
        .fetch_one(&site.pool)
        .await
        .unwrap();
    assert_eq!(accounts, 1);
}

#[sqlx::test(migrations = false)]
async fn https_liga_o_cookie_secure(_: PgPoolOptions, opts: PgConnectOptions) {
    let site = site(opts, MemoryMailer::default(), "https://tennospath.example").await;
    call(
        &site.app,
        "POST",
        "/api/auth/login",
        None,
        Some(json!({ "email": "a@b.com" })),
        None,
    )
    .await;
    let r = call(
        &site.app,
        "POST",
        "/api/auth/verify",
        None,
        Some(json!({ "token": last_token(&site) })),
        None,
    )
    .await;
    assert!(r.cookie.unwrap().contains("; Secure"));
}

#[sqlx::test(migrations = false)]
async fn link_vencido_ou_errado_nao_entra(_: PgPoolOptions, opts: PgConnectOptions) {
    let site = site(opts, MemoryMailer::default(), "http://localhost:5173").await;
    call(
        &site.app,
        "POST",
        "/api/auth/login",
        None,
        Some(json!({ "email": "a@b.com" })),
        None,
    )
    .await;
    let token = last_token(&site);
    sqlx::query("UPDATE app.login_tokens SET expires_at = now() - interval '1 minute'")
        .execute(&site.pool)
        .await
        .unwrap();
    for t in [token.as_str(), "curto", &"f".repeat(64)] {
        let r = call(
            &site.app,
            "POST",
            "/api/auth/verify",
            None,
            Some(json!({ "token": t })),
            None,
        )
        .await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST, "{t}");
    }
    let r = call(
        &site.app,
        "POST",
        "/api/auth/login",
        None,
        Some(json!({ "email": "sem-arroba" })),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
}

#[sqlx::test(migrations = false)]
async fn limita_pedidos_por_email_e_por_ip(_: PgPoolOptions, opts: PgConnectOptions) {
    let site = site(opts, MemoryMailer::default(), "http://localhost:5173").await;
    for _ in 0..3 {
        let r = call(
            &site.app,
            "POST",
            "/api/auth/login",
            None,
            Some(json!({ "email": "a@b.com" })),
            None,
        )
        .await;
        assert_eq!(r.status, StatusCode::NO_CONTENT);
    }
    let r = call(
        &site.app,
        "POST",
        "/api/auth/login",
        None,
        Some(json!({ "email": "a@b.com" })),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(site.mailer.sent.lock().unwrap().len(), 3);

    for i in 0..10 {
        let r = call(
            &site.app,
            "POST",
            "/api/auth/login",
            None,
            Some(json!({ "email": format!("p{i}@b.com") })),
            Some("203.0.113.7"),
        )
        .await;
        assert_eq!(r.status, StatusCode::NO_CONTENT);
    }
    let r = call(
        &site.app,
        "POST",
        "/api/auth/login",
        None,
        Some(json!({ "email": "outro@b.com" })),
        Some("203.0.113.7"),
    )
    .await;
    assert_eq!(r.status, StatusCode::TOO_MANY_REQUESTS);
    // outro IP segue normal
    let r = call(
        &site.app,
        "POST",
        "/api/auth/login",
        None,
        Some(json!({ "email": "outro@b.com" })),
        Some("203.0.113.8"),
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
}

#[sqlx::test(migrations = false)]
async fn smtp_fora_do_ar_vira_502(_: PgPoolOptions, opts: PgConnectOptions) {
    let site = site(
        opts,
        MemoryMailer {
            failing: true,
            ..Default::default()
        },
        "http://localhost:5173",
    )
    .await;
    let r = call(
        &site.app,
        "POST",
        "/api/auth/login",
        None,
        Some(json!({ "email": "a@b.com" })),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::BAD_GATEWAY);
}

#[sqlx::test(migrations = false)]
async fn sem_sessao_responde_401(_: PgPoolOptions, opts: PgConnectOptions) {
    let site = site(opts, MemoryMailer::default(), "http://localhost:5173").await;
    let fake = format!("tp_session={}", "a".repeat(64));
    for (method, uri, cookie) in [
        ("GET", "/api/auth/me", None),
        ("GET", "/api/progress", None),
        ("GET", "/api/progress", Some(fake.as_str())),
        ("DELETE", "/api/account", Some(fake.as_str())),
    ] {
        let r = call(&site.app, method, uri, cookie, None, None).await;
        assert_eq!(r.status, StatusCode::UNAUTHORIZED, "{method} {uri}");
    }
}

#[sqlx::test(migrations = false)]
async fn progresso_com_revisao_entre_dispositivos(_: PgPoolOptions, opts: PgConnectOptions) {
    let site = site(opts, MemoryMailer::default(), "http://localhost:5173").await;
    let pc = sign_in(&site, "a@b.com").await;
    let phone = sign_in(&site, "a@b.com").await;

    let r = call(&site.app, "GET", "/api/progress", Some(&pc), None, None).await;
    assert_eq!(r.body, json!({ "data": null, "revision": 0 }));

    let volt = progress(json!({ "/Lotus/Powersuits/Volt/Volt": "owned" }));
    let r = call(
        &site.app,
        "PUT",
        "/api/progress",
        Some(&pc),
        Some(json!({ "data": volt, "revision": 0 })),
        None,
    )
    .await;
    assert_eq!(
        (r.status, r.body["revision"].as_i64()),
        (StatusCode::OK, Some(1))
    );

    // o celular ainda acha que está na revisão 0: conflito, com o que está salvo
    let braton = progress(json!({ "/Lotus/Weapons/Tenno/Rifle/Rifle": "mastered" }));
    let r = call(
        &site.app,
        "PUT",
        "/api/progress",
        Some(&phone),
        Some(json!({ "data": braton, "revision": 0 })),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.body["revision"], 1);
    assert_eq!(
        r.body["data"]["items"]["/Lotus/Powersuits/Volt/Volt"],
        "owned"
    );

    let r = call(
        &site.app,
        "PUT",
        "/api/progress",
        Some(&phone),
        Some(json!({ "data": braton, "revision": 1 })),
        None,
    )
    .await;
    assert_eq!(r.body["revision"], 2);
    let r = call(&site.app, "GET", "/api/progress", Some(&pc), None, None).await;
    assert_eq!(r.body["revision"], 2);
    assert_eq!(
        r.body["data"]["items"]["/Lotus/Weapons/Tenno/Rifle/Rifle"],
        "mastered"
    );

    // revisão velha também é conflito
    let r = call(
        &site.app,
        "PUT",
        "/api/progress",
        Some(&pc),
        Some(json!({ "data": volt, "revision": 1 })),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT);

    // formato errado
    let r = call(
        &site.app,
        "PUT",
        "/api/progress",
        Some(&pc),
        Some(json!({ "data": { "version": 2 }, "revision": 2 })),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);

    // grande demais
    let huge = progress(json!({ "/x": "a".repeat(1024 * 1024) }));
    let r = call(
        &site.app,
        "PUT",
        "/api/progress",
        Some(&pc),
        Some(json!({ "data": huge, "revision": 2 })),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::PAYLOAD_TOO_LARGE);
}

#[sqlx::test(migrations = false)]
async fn sair_e_apagar_a_conta(_: PgPoolOptions, opts: PgConnectOptions) {
    let site = site(opts, MemoryMailer::default(), "http://localhost:5173").await;
    let pc = sign_in(&site, "a@b.com").await;
    let phone = sign_in(&site, "a@b.com").await;
    let other = sign_in(&site, "c@d.com").await;
    call(
        &site.app,
        "PUT",
        "/api/progress",
        Some(&pc),
        Some(json!({ "data": progress(json!({})), "revision": 0 })),
        None,
    )
    .await;

    // sair encerra só este dispositivo
    let r = call(&site.app, "POST", "/api/auth/logout", Some(&pc), None, None).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    assert!(r.cookie.unwrap().contains("Max-Age=0"));
    assert_eq!(
        call(&site.app, "GET", "/api/auth/me", Some(&pc), None, None)
            .await
            .status,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        call(&site.app, "GET", "/api/auth/me", Some(&phone), None, None)
            .await
            .status,
        StatusCode::OK
    );
    // sair sem sessão também responde certo
    assert_eq!(
        call(&site.app, "POST", "/api/auth/logout", None, None, None)
            .await
            .status,
        StatusCode::NO_CONTENT
    );

    let r = call(
        &site.app,
        "DELETE",
        "/api/account",
        Some(&phone),
        None,
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    assert_eq!(
        call(&site.app, "GET", "/api/auth/me", Some(&phone), None, None)
            .await
            .status,
        StatusCode::UNAUTHORIZED
    );
    let left: (i64, i64, i64) = sqlx::query_as(concat!(
        "SELECT (SELECT count(*) FROM app.accounts), (SELECT count(*) FROM app.progress),",
        " (SELECT count(*) FROM app.sessions)"
    ))
    .fetch_one(&site.pool)
    .await
    .unwrap();
    assert_eq!(left, (1, 0, 1), "só a outra conta e a sessão dela ficam");
    assert_eq!(
        call(&site.app, "GET", "/api/auth/me", Some(&other), None, None)
            .await
            .status,
        StatusCode::OK
    );
}
