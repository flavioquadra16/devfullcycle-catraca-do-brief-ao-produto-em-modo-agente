// Wave 5 integrada em paralelo.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";
import { openDb } from "../src/db.js";

process.env.GATEWAY_FAST = "1";

let base;
let server;

function nextMonthLocal() {
  const date = new Date();
  date.setMonth(date.getMonth() + 1);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T21:00`;
}

async function form(path, fields, cookie = "") {
  return fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie },
    body: new URLSearchParams(fields),
    redirect: "manual",
  });
}

async function login(email, password) {
  const response = await form("/login", { email, password });
  return (response.headers.getSetCookie?.() || []).map((item) => item.split(";")[0]).join("; ");
}

before(async () => {
  const app = createApp({ db: openDb(":memory:"), workerMs: 30 });
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));

test("F06 check-in segue a ordem do brief e isola o outro evento", async () => {
  const orgA = await login("ana.organizadora@catraca.local", "senha-organizador-a");
  const created = await form("/organizer/events", {
    name: "Check-in",
    startsAt: nextMonthLocal(),
    location: "Bar",
    capacity: "2",
    price: "10,00",
  }, orgA);
  const id = created.headers.get("location").split("/").pop();
  await form(`/organizer/events/${id}/publish`, {}, orgA);
  const buyer = await login("participante@catraca.local", "senha-participante");
  await form(`/events/${id}/purchase`, { cardNumber: "4000000000000001" }, buyer);
  const mine = await fetch(`${base}/me/tickets`, { headers: { cookie: buyer } });
  const code = (await mine.text()).match(/ticket-code">([A-Z0-9]+)/)[1];
  await new Promise((resolve) => setTimeout(resolve, 200));

  const first = await form(`/organizer/events/${id}/checkin`, { code }, orgA);
  assert.match(await first.text(), /Entrada liberada/);
  const second = await form(`/organizer/events/${id}/checkin`, { code }, orgA);
  assert.match(await second.text(), /Ingresso já utilizado/);
  const unknown = await form(`/organizer/events/${id}/checkin`, { code: "ZZZZZZZZ" }, orgA);
  assert.match(await unknown.text(), /Ingresso inválido para este evento/);

  const orgB = await login("bruno.organizador@catraca.local", "senha-organizador-b");
  const other = await form("/organizer/events", {
    name: "Outro",
    startsAt: nextMonthLocal(),
    location: "Sala",
    capacity: "1",
    price: "20,00",
  }, orgB);
  const otherId = other.headers.get("location").split("/").pop();
  await form(`/organizer/events/${otherId}/publish`, {}, orgB);
  const foreign = await fetch(`${base}/api/partner/events/${otherId}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": "catraca-partner-dev-key" },
    body: JSON.stringify({ buyerEmail: "b@example.com", cardNumber: "4000000000000001" }),
  });
  const foreignCode = (await foreign.json()).code;
  const rejected = await form(`/organizer/events/${id}/checkin`, { code: foreignCode }, orgA);
  assert.match(await rejected.text(), /Ingresso inválido para este evento/);
});

