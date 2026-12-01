// Локал туршилт: node test.js  (жинхэнэ мэйл илгээхгүй)
const assert = require('assert');
const { processJob, validate, buildMessage } = require('./mail');
const sale = { invoiceNum: 'INV-1', customer: 'Бат', status: 'completed', creditRemaining: 0, items: [{ line: 'shock' }] };
const job = { type: 'sale_docs', saleId: 's1', invoiceNum: 'INV-1', to: 'bat@example.com', createdBy: 'a@b.mn', status: 'pending',
  files: [{ path: 'attachments/2026/12/1_INV-1_barimt.pdf', name: 'INV-1_barimt.pdf' }, { path: 'attachments/2026/12/2_INV-1_batalgaa.pdf', name: 'INV-1_batalgaa.pdf' }] };
let sent = null;
const deps = { getSale: async () => sale, getRole: async () => 'cashier', countSends: async () => 1, readFile: async () => Buffer.from('%PDF'),
  receiptConfig: async () => ({ phone: '75751595' }), send: async m => { sent = m; return { messageId: 'x' }; } };
(async () => {
  assert.deepStrictEqual(await processJob(job, deps), { status: 'sent', messageId: 'x' });
  assert.equal(sent.to, 'bat@example.com'); assert.equal(sent.attachments.length, 2);
  assert.match(sent.subject, /RUNS · Every Motors — Төлбөрийн баримт INV-1/);
  assert.match(sent.text, /баталгааны хуудас/);
  assert.equal(validate({ ...job, to: 'a@b.com, c@d.com' }), 'И-мэйл хаяг буруу');
  assert.equal(validate({ ...job, files: [{ path: 'users/x.pdf' }] }), 'Хавсралтын зам буруу');
  assert.equal((await processJob(job, { ...deps, getRole: async () => null })).error, 'Ажилтны эрх алга');
  assert.equal((await processJob(job, { ...deps, countSends: async () => 9 })).status, 'error');
  assert.equal((await processJob(job, { ...deps, send: async () => { throw new Error('auth failed'); } })).error, 'auth failed');
  const m = buildMessage({ files: [{ path: 'attachments/x_barimt.pdf' }] }, { ...sale, customer: 'Энгийн үйлчлүүлэгч', items: [{ line: 'motys' }], status: 'credit_unpaid', creditRemaining: 5 }, {});
  assert.match(m.subject, /^Moty's · Every Motors — Нэхэмжлэх/); assert.match(m.text, /^Сайн байна уу!/);
  console.log('Бүх туршилт амжилттай ✓');
})().catch(e => { console.error(e); process.exit(1); });
