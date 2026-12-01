// И-мэйлийн дараалал (mailQueue) боловсруулах үндсэн логик.
// Firebase-ээс тусдаа байлгаснаар локал дээр туршиж болно (test.js).

const SMTP = { host: 'bizmail23.itools.mn', port: 465, secure: true, user: 'info@everymotors.mn' };
const FROM_NAME = 'Every Motors';
const MAX_FILES = 3;
const MAX_SENDS_PER_SALE = 5;
const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i;

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function validate(job) {
  if (!job || job.type !== 'sale_docs') return 'Тодорхойгүй төрөл';
  const to = String(job.to || '');
  if (!EMAIL_RE.test(to) || to.length > 120) return 'И-мэйл хаяг буруу';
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

// deps: { getSale(id), getRole(email), countSends(saleId), readFile(path) -> Buffer, send(msg), receiptConfig() }
async function processJob(job, deps) {
  const bad = validate(job);
  if (bad) return { status: 'error', error: bad };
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

module.exports = { SMTP, validate, buildMessage, processJob };
