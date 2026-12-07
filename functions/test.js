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
  // Барааны захиалга
  const po = { code: 'PO-261206-1', supplierName: 'Yokoso', date: '2026-12-06', status: 'draft', items: [{ productId: 'p1', name: 'Yokoso масло шүүр', qty: 20 }, { productId: 'p2', name: 'Yokoso агаар шүүгч', qty: 10 }], notes: 'Яаралтай' };
  const poJob = { type: 'purchase_order', poId: 'po1', to: 'order@yokoso.mn', createdBy: 'a@b.mn', status: 'pending', files: [] };
  let marked = null;
  const poDeps = { ...deps, getRole: async () => 'admin', getPo: async () => po, countPoSends: async () => 1, markPo: async (id, d) => { marked = d; } };
  assert.deepStrictEqual(await processJob(poJob, poDeps), { status: 'sent', messageId: 'x' });
  assert.equal(sent.to, 'order@yokoso.mn'); assert.match(sent.subject, /Барааны захиалга PO-261206-1/);
  assert.match(sent.text, /Yokoso масло шүүр — 20 ш/); assert.match(sent.text, /Нийт: 30 ш/); assert.equal(marked.status, 'sent');
  assert.equal((await processJob(poJob, { ...poDeps, getRole: async () => 'cashier' })).status, 'sent');
  assert.equal((await processJob(poJob, { ...poDeps, getRole: async () => null })).status, 'error');
  assert.equal((await processJob({ ...poJob, poId: '' }, poDeps)).error, 'Захиалга заагаагүй');
  assert.equal((await processJob(poJob, { ...poDeps, getPo: async () => ({ ...po, status: 'cancelled' }) })).error, 'Цуцлагдсан захиалга');
  // Тооцоо нийлсэн акт
  const actJob = { type: 'settlement_act', supplierId: 's1', customer: 'Yokoso (AUTO ART)', invoiceNum: 'TA-261207-1', to: 'acc@yokoso.mn', createdBy: 'a@b.mn', status: 'pending',
    files: [{ path: 'attachments/2026/12/1_TA-261207-1_tootsoo_niilsen_akt.pdf', name: 'TA-261207-1_tootsoo_niilsen_akt.pdf' }], periodFrom: '2026.10.30', periodTo: '2026.12.07', qty: 42, total: 499000 };
  assert.deepStrictEqual(await processJob(actJob, { ...deps, getRole: async () => 'admin' }), { status: 'sent', messageId: 'x' });
  assert.equal(sent.to, 'acc@yokoso.mn'); assert.equal(sent.attachments.length, 1); assert.equal(sent.attachments[0].filename, 'TA-261207-1_tootsoo_niilsen_akt.pdf');
  assert.match(sent.subject, /Тооцоо нийлсэн акт TA-261207-1 \(2026\.10\.30 – 2026\.12\.07\)/); assert.match(sent.text, /499,000₮/); assert.match(sent.text, /гарын үсэг, тамгатай/);
  assert.equal((await processJob(actJob, { ...deps, getRole: async () => 'cashier' })).error, 'Зөвхөн менежер илгээнэ');
  assert.equal(validate({ ...actJob, files: [] }), 'Хавсралтын тоо буруу');
  assert.equal(validate({ ...actJob, files: [{ path: 'receiving/x.pdf' }] }), 'Хавсралтын зам буруу');
  console.log('Бүх туршилт амжилттай ✓');
})().catch(e => { console.error(e); process.exit(1); });
