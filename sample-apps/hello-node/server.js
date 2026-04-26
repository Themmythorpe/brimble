import express from "express";

const app = express();
const port = Number(process.env.PORT || 3000);

app.get("/", (_req, res) => {
  res.type("html").send(
    `<!doctype html><html><head><meta charset="utf-8"><title>Hello</title></head><body><h1>Hello from Railpack</h1><p>PORT=${port}</p></body></html>`,
  );
});

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.listen(port, "0.0.0.0", () => {
  console.log(`listening on ${port}`);
});
