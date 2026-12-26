//! Envio do link mágico por e-mail. Em dev vai para o Mailpit; nos testes, para a memória.

use std::{future::Future, pin::Pin, sync::Mutex};

use anyhow::Context;
use lettre::{
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
    message::{Mailbox, MultiPart},
    transport::smtp::authentication::Credentials,
};

use crate::config::{SmtpConfig, SmtpTls};

/// Um e-mail para mandar: destino, assunto, texto e HTML.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Mail {
    pub to: String,
    pub subject: String,
    pub text: String,
    pub html: String,
}

pub type SendFuture<'a> = Pin<Box<dyn Future<Output = anyhow::Result<()>> + Send + 'a>>;

pub trait Mailer: Send + Sync {
    fn send(&self, mail: Mail) -> SendFuture<'_>;
}

pub struct SmtpMailer {
    transport: AsyncSmtpTransport<Tokio1Executor>,
    from: Mailbox,
}

impl SmtpMailer {
    pub fn new(cfg: &SmtpConfig) -> anyhow::Result<Self> {
        let builder = match cfg.tls {
            SmtpTls::None => AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(&cfg.host),
            SmtpTls::StartTls => AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&cfg.host)?,
            SmtpTls::Tls => AsyncSmtpTransport::<Tokio1Executor>::relay(&cfg.host)?,
        };
        let builder = builder.port(cfg.port);
        let builder = match (&cfg.user, &cfg.password) {
            (Some(u), Some(p)) => builder.credentials(Credentials::new(u.clone(), p.clone())),
            _ => builder,
        };
        Ok(Self {
            transport: builder.build(),
            from: cfg.from.parse().context("MAIL_FROM inválido")?,
        })
    }
}

impl Mailer for SmtpMailer {
    fn send(&self, mail: Mail) -> SendFuture<'_> {
        Box::pin(async move {
            let message = Message::builder()
                .from(self.from.clone())
                .to(mail.to.parse().context("destino inválido")?)
                .subject(mail.subject)
                .multipart(MultiPart::alternative_plain_html(mail.text, mail.html))?;
            self.transport.send(message).await?;
            Ok(())
        })
    }
}

/// Guarda os e-mails em vez de enviar (testes). Com `failing`, toda tentativa dá erro.
#[derive(Default)]
pub struct MemoryMailer {
    pub sent: Mutex<Vec<Mail>>,
    pub failing: bool,
}

impl Mailer for MemoryMailer {
    fn send(&self, mail: Mail) -> SendFuture<'_> {
        Box::pin(async move {
            anyhow::ensure!(!self.failing, "SMTP fora do ar");
            self.sent.lock().unwrap().push(mail);
            Ok(())
        })
    }
}
