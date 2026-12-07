// И-мэйлийн дараалал (mailQueue) боловсруулах үндсэн логик.
// Firebase-ээс тусдаа байлгаснаар локал дээр туршиж болно (test.js).

const SMTP = { host: 'bizmail23.itools.mn', port: 465, secure: true, user: 'info@everymotors.mn' };
const FROM_NAME = 'Every Motors';
const MAX_FILES = 3;
const MAX_SENDS_PER_SALE = 5;
const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i;

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MAX_SENDS_PER_PO = 5;

function validate(job) {
  if (!job || !['sale_docs', 'purchase_order', 'settlement_act'].includes(job.type)) return 'Тодорхойгүй төрөл';
  const to = String(job.to || '');
  if (!EMAIL_RE.test(to) || to.length > 120) return 'И-мэйл хаяг буруу';
  if (job.type === 'purchase_order') return job.poId && typeof job.poId === 'string' ? null : 'Захиалга заагаагүй';
  if (job.type === 'settlement_act') {
    const f = Array.isArray(job.files) ? job.files : [];
    if (f.length !== 1) return 'Хавсралтын тоо буруу';
    const p = String(f[0] && f[0].path || '');
    if (!p.startsWith('attachments/') || !p.endsWith('.pdf') || p.includes('..')) return 'Хавсралтын зам буруу';
    return null;
  }
  if (!job.saleId || typeof job.saleId !== 'string') return 'Борлуулалт заагаагүй';
  const files = Array.isArray(job.files) ? job.files : [];
  if (!files.length || files.length > MAX_FILES) return 'Хавсралтын тоо буруу';
  for (const f of files) {
    const p = String(f && f.path || '');
    if (!p.startsWith('attachments/') || !p.endsWith('.pdf') || p.includes('..')) return 'Хавсралтын зам буруу';
  }
  return null;
}

function buildMessage(job, sale, cfg) {
  const name = sale.customer && sale.customer !== 'Энгийн үйлчлүүлэгч' ? sale.customer : '';
  const lines = new Set((sale.items || []).map(i => i.line || 'motys'));
  const brand = [...lines].some(l => l !== 'motys') ? 'RUNS · Every Motors' : "Moty's · Every Motors";
  const paid = sale.status === 'completed' && !Number(sale.creditRemaining);
  const docWord = paid ? 'төлбөрийн баримт' : 'нэхэмжлэх';
  const hasWarranty = job.files.some(f => /batalgaa/.test(f.path));
  const what = docWord + (hasWarranty ? ', баталгааны хуудас' : '');
  const phone = cfg.phone || '';
  const subject = `${brand} — ${paid ? 'Төлбөрийн баримт' : 'Нэхэмжлэх'} ${sale.invoiceNum || ''}`.trim();
  const text = [
    `Сайн байна уу${name ? ', ' + name : ''}!`,
    '',
    `Every Motors-оор үйлчлүүлсэнд баярлалаа. Таны ${sale.invoiceNum || ''} дугаартай худалдан авалтын ${what} хавсралтад байна.`,
    hasWarranty ? 'Баталгааны хуудсаа хадгалаарай. Баталгаат засвар, солилтод хэрэгтэй.' : '',
    '',
    `Асуулт байвал: ${phone ? phone + ' · ' : ''}${SMTP.user}`,
    'Every Motors'
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111;line-height:1.5">
<p>Сайн байна уу${name ? ', ' + esc(name) : ''}!</p>
<p>Every Motors-оор үйлчлүүлсэнд баярлалаа. Таны <b>${esc(sale.invoiceNum || '')}</b> дугаартай худалдан авалтын ${esc(what)} хавсралтад байна.</p>
${hasWarranty ? '<p>Баталгааны хуудсаа хадгалаарай. Баталгаат засвар, солилтод хэрэгтэй.</p>' : ''}
<p style="color:#555">Асуулт байвал: ${phone ? esc(phone) + ' · ' : ''}<a href="mailto:${SMTP.user}">${SMTP.user}</a><br>Every Motors</p>
</div>`;
  return { subject, text, html };
}

// Нийлүүлэгчид илгээх барааны захиалга (хавсралтгүй, хүснэгттэй мэйл)
function buildPoMessage(po, cfg) {
  const items = Array.isArray(po.items) ? po.items : [];
  const total = items.reduce((a, it) => a + (Number(it.qty) || 0), 0);
  const phone = cfg.phone || '';
  const subject = `Every Motors — Барааны захиалга ${po.code || ''}`.trim();
  const text = [
    `Сайн байна уу${po.supplierName ? ', ' + po.supplierName : ''}!`,
    '',
    `Every Motors (${cfg.companyName || 'Эвримоторс ХХК'}) дараах барааг захиалж байна. Захиалгын дугаар: ${po.code || ''}, огноо: ${po.date || ''}.`,
    '',
    ...items.map((it, i) => `${i + 1}. ${it.name} — ${it.qty} ш`),
    `Нийт: ${total} ш`,
    po.notes ? '\nТэмдэглэл: ' + po.notes : '',
    '',
    'Захиалгыг хүлээн авсан тухайгаа энэ мэйлд хариу бичиж мэдэгдэнэ үү.',
    `Холбоо барих: ${phone ? phone + ' · ' : ''}${SMTP.user}`,
    'Every Motors'
  ].join('\n');
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111;line-height:1.5">
<p>Сайн байна уу${po.supplierName ? ', ' + esc(po.supplierName) : ''}!</p>
<p>Every Motors (${esc(cfg.companyName || 'Эвримоторс ХХК')}) дараах барааг захиалж байна.<br>Захиалгын дугаар: <b>${esc(po.code || '')}</b> · Огноо: ${esc(po.date || '')}</p>
<table style="border-collapse:collapse;min-width:360px">
<tr><th style="border:1px solid #bbb;padding:6px 10px;background:#f2f2f2">№</th><th style="border:1px solid #bbb;padding:6px 10px;background:#f2f2f2;text-align:left">Барааны нэр</th><th style="border:1px solid #bbb;padding:6px 10px;background:#f2f2f2">Тоо (ш)</th></tr>
${items.map((it, i) => `<tr><td style="border:1px solid #bbb;padding:6px 10px">${i + 1}</td><td style="border:1px solid #bbb;padding:6px 10px">${esc(it.name)}</td><td style="border:1px solid #bbb;padding:6px 10px;text-align:right">${esc(it.qty)}</td></tr>`).join('\n')}
<tr><th colspan="2" style="border:1px solid #bbb;padding:6px 10px;text-align:right">Нийт</th><th style="border:1px solid #bbb;padding:6px 10px;text-align:right">${total}</th></tr>
</table>
${po.notes ? `<p><b>Тэмдэглэл:</b> ${esc(po.notes)}</p>` : ''}
<p>Захиалгыг хүлээн авсан тухайгаа энэ мэйлд хариу бичиж мэдэгдэнэ үү.</p>
<p style="color:#555">Холбоо барих: ${phone ? esc(phone) + ' · ' : ''}<a href="mailto:${SMTP.user}">${SMTP.user}</a><br>Every Motors</p>
</div>`;
  return { subject, text, html };
}

// Нийлүүлэгчид тооцоо нийлсэн акт (PDF хавсралттай) — зөвхөн менежер
function buildActMessage(job, cfg) {
  const phone = cfg.phone || '', company = cfg.companyName || 'Эвримоторс ХХК';
  const money = v => Math.round(Number(v) || 0).toLocaleString('en-US');
  const period = `${job.periodFrom || ''} – ${job.periodTo || ''}`;
  const subject = `Every Motors — Тооцоо нийлсэн акт ${job.invoiceNum || ''} (${period})`;
  const text = [
    `Сайн байна уу${job.customer ? ', ' + job.customer : ''}!`,
    '',
    `${company} нь ${period} хугацааны танай барааны борлуулалтын тайлан, тооцоо нийлсэн актыг хавсаргаж байна.`,
    `Энэ хугацаанд борлуулсан: ${Number(job.qty) || 0} ш · Төлөх дүн: ${job.totalText ? String(job.totalText).slice(0, 80) : money(job.total) + '₮'}`,
    '',
    'Актыг шалгаж, зөрүүгүй бол гарын үсэг, тамгатайгаар баталгаажуулан энэ мэйлд хариу илгээнэ үү. Зөрүү байвал 5 хоногт багтаан мэдэгдэнэ үү.',
    '',
    `Холбоо барих: ${phone ? phone + ' · ' : ''}${SMTP.user}`,
    'Every Motors'
  ].join('\n');
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111;line-height:1.5">
<p>Сайн байна уу${job.customer ? ', ' + esc(job.customer) : ''}!</p>
<p>${esc(company)} нь <b>${esc(period)}</b> хугацааны танай барааны борлуулалтын тайлан, тооцоо нийлсэн актыг хавсаргаж байна.</p>
<p>Энэ хугацаанд борлуулсан: <b>${Number(job.qty) || 0} ш</b> · Төлөх дүн: <b>${job.totalText ? esc(String(job.totalText).slice(0, 80)) : money(job.total) + '₮'}</b></p>
<p>Актыг шалгаж, зөрүүгүй бол <b>гарын үсэг, тамгатайгаар баталгаажуулан</b> энэ мэйлд хариу илгээнэ үү. Зөрүү байвал 5 хоногт багтаан мэдэгдэнэ үү.</p>
<p style="color:#555">Холбоо барих: ${phone ? esc(phone) + ' · ' : ''}<a href="mailto:${SMTP.user}">${SMTP.user}</a><br>Every Motors</p>
</div>`;
  return { subject, text, html };
}

async function processActJob(job, deps) {
  const role = job.createdBy ? await deps.getRole(job.createdBy) : null;
  if (role !== 'admin') return { status: 'error', error: 'Зөвхөн менежер илгээнэ' };
  const cfg = (await deps.receiptConfig()) || {};
  const msg = buildActMessage(job, cfg);
  const f = job.files[0];
  const content = await deps.readFile(f.path);
  const filename = String(f.name || f.path.split('/').pop()).replace(/^\d+_/, '').replace(/[^\w.\-]/g, '_');
  try {
    const info = await deps.send({ from: { name: FROM_NAME, address: SMTP.user }, to: job.to, replyTo: SMTP.user, subject: msg.subject, text: msg.text, html: msg.html, attachments: [{ filename, content, contentType: 'application/pdf' }] });
    return { status: 'sent', messageId: info && info.messageId || '' };
  } catch (e) {
    return { status: 'error', error: String(e && e.message || e).slice(0, 300) };
  }
}

async function processPoJob(job, deps) {
  const role = job.createdBy ? await deps.getRole(job.createdBy) : null;
  if (!['admin', 'cashier'].includes(role)) return { status: 'error', error: 'Ажилтны эрх алга' };
  const po = await deps.getPo(job.poId);
  if (!po) return { status: 'error', error: 'Захиалга олдсонгүй' };
  if (po.status === 'cancelled') return { status: 'error', error: 'Цуцлагдсан захиалга' };
  if (!Array.isArray(po.items) || !po.items.length) return { status: 'error', error: 'Захиалгад бараа алга' };
  if ((await deps.countPoSends(job.poId)) > MAX_SENDS_PER_PO) return { status: 'error', error: `Нэг захиалгыг ${MAX_SENDS_PER_PO}-аас олон удаа илгээхгүй` };
  const cfg = (await deps.receiptConfig()) || {};
  const msg = buildPoMessage(po, cfg);
  try {
    const info = await deps.send({ from: { name: FROM_NAME, address: SMTP.user }, to: job.to, replyTo: SMTP.user, subject: msg.subject, text: msg.text, html: msg.html });
    await deps.markPo(job.poId, { status: po.status === 'received' ? 'received' : 'sent', sentTo: job.to, lastMailError: '' });
    return { status: 'sent', messageId: info && info.messageId || '' };
  } catch (e) {
    const error = String(e && e.message || e).slice(0, 300);
    await deps.markPo(job.poId, { lastMailError: error }).catch(() => {});
    return { status: 'error', error };
  }
}

// deps: { getSale(id), getRole(email), countSends(saleId), readFile(path) -> Buffer, send(msg), receiptConfig() }
async function processJob(job, deps) {
  const bad = validate(job);
  if (bad) return { status: 'error', error: bad };
  if (job.type === 'purchase_order') return processPoJob(job, deps);
  if (job.type === 'settlement_act') return processActJob(job, deps);
  const role = job.createdBy ? await deps.getRole(job.createdBy) : null;
  if (!['admin', 'cashier'].includes(role)) return { status: 'error', error: 'Ажилтны эрх алга' };
  const sale = await deps.getSale(job.saleId);
  if (!sale) return { status: 'error', error: 'Борлуулалт олдсонгүй' };
  if (job.invoiceNum && sale.invoiceNum && job.invoiceNum !== sale.invoiceNum) return { status: 'error', error: 'Баримтын дугаар таарахгүй' };
  if ((await deps.countSends(job.saleId)) > MAX_SENDS_PER_SALE) return { status: 'error', error: `Нэг борлуулалтад ${MAX_SENDS_PER_SALE}-аас олон удаа илгээхгүй` };
  const cfg = (await deps.receiptConfig()) || {};
  const msg = buildMessage(job, sale, cfg);
  const attachments = [];
  for (const f of job.files) {
    const content = await deps.readFile(f.path);
    const fname = String(f.name || f.path.split('/').pop()).replace(/^\d+_/, '').replace(/[^\w.\-]/g, '_');
    attachments.push({ filename: fname, content, contentType: 'application/pdf' });
  }
  try {
    const info = await deps.send({
      from: { name: FROM_NAME, address: SMTP.user }, to: job.to, replyTo: SMTP.user,
      subject: msg.subject, text: msg.text, html: msg.html, attachments
    });
    return { status: 'sent', messageId: info && info.messageId || '' };
  } catch (e) {
    return { status: 'error', error: String(e && e.message || e).slice(0, 300) };
  }
}

module.exports = { SMTP, validate, buildMessage, buildPoMessage, buildActMessage, processJob };
