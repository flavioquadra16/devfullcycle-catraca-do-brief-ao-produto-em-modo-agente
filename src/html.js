export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function page({ title, user, body }) {
  const nav = [
    `<a href="/">Vitrine</a>`,
    user?.role === "participant" ? `<a href="/me/tickets">Meus ingressos</a>` : "",
    user?.role === "organizer" ? `<a href="/organizer">Área do organizador</a>` : "",
    user
      ? `<form method="post" action="/logout"><button type="submit">Sair</button></form>`
      : `<a href="/login">Entrar</a> <a href="/signup">Criar conta</a>`,
  ]
    .filter(Boolean)
    .join(" ");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} · Catraca</title>
  <style>
    :root { color-scheme: light; font-family: "Segoe UI", sans-serif; }
    body { margin: 0 auto; max-width: 880px; padding: 24px; line-height: 1.45; background: #fff; color: #1a1a1a; }
    a { color: #0b57d0; }
    header { display: flex; justify-content: space-between; gap: 16px; align-items: center; margin-bottom: 24px; }
    nav { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
    form.inline, nav form { display: inline; }
    .card { border: 1px solid #ccc; border-radius: 8px; padding: 16px; margin: 12px 0; }
    .error { color: #8a1f1f; }
    label { display: block; margin: 8px 0; }
    input, button { font: inherit; padding: 6px 8px; }
    dl { display: grid; grid-template-columns: 220px 1fr; gap: 6px 12px; }
    dt { font-weight: 600; }
  </style>
</head>
<body>
  <header>
    <strong><a href="/">Catraca</a></strong>
    <nav>${nav}</nav>
  </header>
  <main>${body}</main>
</body>
</html>`;
}

export function formatWhen(startsAt) {
  const time = Date.parse(startsAt);
  if (!Number.isFinite(time)) return startsAt;
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(time);
}
