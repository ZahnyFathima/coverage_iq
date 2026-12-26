// Stands in for the AI provider in browser tests. It speaks the OpenAI format, so the app's real provider code runs against it.
import http from "node:http";
const CALLS = [[/lovin dubai/i, "explain_transaction", { publication: "Lovin Dubai" }], [/last deduction/i, "explain_transaction", {}], [/afford/i, "what_balance_buys", {}], [/next tier|الفئة التالية/i, "get_tier_progress", {}], [/book gulf business/i, "propose_request", { publication: "Gulf Business", story_angle: "A clean-beauty story" }], [/account lead/i, "offer_account_lead", { message: "Can we reuse the quote?" }], [/low on balance/i, "list_clients", { low_balance_only: true }], [/receipt/i, "get_coverage_receipt", { publication: "Forbes" }]];
const usage = { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 };
http.createServer(async (req, res) => {
  if (req.method !== "POST") return res.end("ok");
  let raw = ""; for await (const c of req) raw += c; const b = JSON.parse(raw); const last = b.messages.at(-1);
  if (b.response_format) {
    const article = /<article-\w+>\n([\s\S]*)\n<\/article/.exec(last.content)[1];
    const items = [...last.content.split("<article-")[0].matchAll(/^(B\d) \(\w+\): (".*")$/gm)].map(([, code, q]) => { const want = JSON.parse(q), at = article.toLowerCase().indexOf(want.toLowerCase()); return { code, status: at < 0 ? "not_met" : "met", evidence: at < 0 ? null : article.slice(at, at + want.length), note: at < 0 ? "The article doesn't say this." : "Said directly." }; });
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ id: "x", object: "chat.completion", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify({ items, sentiment: "positive", sentiment_quote: null, competitors: [], sponsored: false, summary: "A story about the brand." }) } }], usage }));
  }
  res.setHeader("content-type", "text/event-stream");
  const send = (delta, finish_reason = null) => res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
  const end = () => { res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: [], usage })}\n\n`); res.end("data: [DONE]\n\n"); };
  const hit = last.role === "user" && CALLS.find(([r]) => r.test(last.content));
  if (hit) { send({ role: "assistant", tool_calls: [{ index: 0, id: "c1", type: "function", function: { name: hit[1], arguments: JSON.stringify(hit[2]) } }] }); send({}, "tool_calls"); return end(); }
  if (/slowly/.test(last.content)) { for (let i = 0; i < 100 && !res.destroyed; i++) { send({ content: `word${i} ` }); await new Promise((r) => setTimeout(r, 200)); } send({}, "stop"); return end(); }
  send({ role: "assistant", content: last.role === "tool" ? "Here is what I found." : "I can only help with your wallet and coverage." }); send({}, "stop"); end();
}).listen(3002, () => console.log("fake AI on 3002"));
