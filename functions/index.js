const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const nodemailer = require('nodemailer');
const { SMTP, processJob } = require('./mail');

admin.initializeApp();
const db = admin.firestore();

// info@everymotors.mn-ийн нууц үг. Кодонд биш, Firebase-ийн нууц хадгалах хэсэгт байна:
//   firebase functions:secrets:set SMTP_PASS
const SMTP_PASS = defineSecret('SMTP_PASS');

// Firestore-ийн байршилтай ижил байх ёстой (Firestore → Database → Location)
const REGION = 'us-central1';

exports.sendQueuedMail = onDocumentCreated(
  { document: 'mailQueue/{id}', region: REGION, secrets: [SMTP_PASS], maxInstances: 2, timeoutSeconds: 120, memory: '256MiB' },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const job = snap.data();
    if (job.status !== 'pending') return;
    const transport = nodemailer.createTransport({
      host: SMTP.host, port: SMTP.port, secure: SMTP.secure,
      auth: { user: SMTP.user, pass: SMTP_PASS.value() }
    });
    const bucket = admin.storage().bucket();
    const result = await processJob(job, {
      getSale: async id => { const d = await db.collection('sales').doc(id).get(); return d.exists ? d.data() : null; },
      getRole: async email => { const d = await db.collection('users').doc(String(email).toLowerCase()).get(); return d.exists ? d.data().role : null; },
      countSends: async saleId => (await db.collection('mailQueue').where('saleId', '==', saleId).count().get()).data().count,
      readFile: async path => (await bucket.file(path).download())[0],
      receiptConfig: async () => { const d = await db.collection('settings').doc('receiptConfig').get(); return d.exists ? d.data() : {}; },
      getPo: async id => { const d = await db.collection('purchaseOrders').doc(id).get(); return d.exists ? d.data() : null; },
      countPoSends: async poId => (await db.collection('mailQueue').where('poId', '==', poId).count().get()).data().count,
      markPo: (id, data) => db.collection('purchaseOrders').doc(id).update({ ...data, sentAt: admin.firestore.FieldValue.serverTimestamp() }),
      send: msg => transport.sendMail(msg)
    });
    await snap.ref.update({ ...result, processedAt: admin.firestore.FieldValue.serverTimestamp() });
  }
);
