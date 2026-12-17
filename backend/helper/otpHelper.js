const crypto = require("crypto");
const moment = require("moment");
const { emailOtps, phoneOtps, customers, users, op } = require("../models");
const { sendMail } = require("./mailHelper");
const { isSmsConfigured, sendSms } = require("./smsHelper");
const { saveLog } = require("../utils/logHelper");

// Имэйл / утсаар (SMS) нэг удаагийн код илгээж, шалгах үйлчилгээ.
// purpose: кодыг юунд ашиглахыг ялгана ("login" гэх мэт) - нэг зорилгын код нөгөөд хүчингүй.
const EMAIL_OTP_LENGTH = 6;
const PHONE_OTP_LENGTH = 4;
const OTP_TTL_SECONDS = 10 * 60;
const OTP_RESEND_SECONDS = 60;
const OTP_MAX_ATTEMPTS = 5;

const FORMAT = "YYYY-MM-DD HH:mm:ss";
const now = () => moment().utcOffset("+0800").format(FORMAT);
const parseAt = (value) => moment(value, FORMAT).utcOffset("+0800", true);
const secondsSince = (value) =>
  value ? moment().diff(parseAt(value), "seconds") : Infinity;

const hashOtp = (key, code) =>
  crypto
    .createHmac("sha256", process.env.JWT_SECRET || "otp")
    .update(`${key}:${code}`)
    .digest("hex");
const newOtp = (length) =>
  String(crypto.randomInt(0, 10 ** length)).padStart(length, "0");

// Код deliver(code)-оор илгээгээд hash-ийг хадгална. Өмнөх код байвал хүчингүй болно.
// Буцаах: { success, message, data: { expires_in, resend_in } }
const sendOtp = async ({ model, where, key, code, deliver, message }) => {
  const existing = await model.findOne({ where });

  const wait = OTP_RESEND_SECONDS - secondsSince(existing?.sent_at);
  if (wait > 0)
    return {
      success: false,
      data: { resend_in: wait },
      message: `${wait} секундын дараа дахин код авна уу`,
    };

  await deliver(code);

  const at = now();
  const values = {
    otp_hash: hashOtp(key, code),
    expires_at: parseAt(at).add(OTP_TTL_SECONDS, "seconds").format(FORMAT),
    sent_at: at,
    attempts: 0,
    updated_at: at,
  };
  if (existing) await existing.update(values);
  else await model.create({ ...where, created_at: at, ...values });

  return {
    success: true,
    data: { expires_in: OTP_TTL_SECONDS, resend_in: OTP_RESEND_SECONDS },
    message,
  };
};

// Кодыг шалгана. Зөв бол кодыг устгана (дахин ашиглагдахгүй).
// Буцаах: { success, message }
const verifyOtp = async ({ model, where, key, code }) => {
  const invalid = (message) => ({ success: false, message });

  const row = await model.findOne({ where });
  if (!row) return invalid("Эхлээд код авна уу");
  if (row.attempts >= OTP_MAX_ATTEMPTS)
    return invalid("Оролдлого хэтэрлээ. Шинэ код авна уу");
  if (moment().isAfter(parseAt(row.expires_at)))
    return invalid("Кодын хугацаа дууссан. Шинэ код авна уу");

  const matches = crypto.timingSafeEqual(
    Buffer.from(hashOtp(key, code)),
    Buffer.from(row.otp_hash),
  );
  if (!matches) {
    await row.increment("attempts");
    return invalid("Код буруу байна");
  }

  await row.destroy();
  return { success: true, message: "" };
};

const subjects = {
  login: "нэвтрэх код",
  // "email:<userId>" - нэвтэрсэн хэрэглэгч имэйлээ солих
  email: "имэйл баталгаажуулах код",
  // "password:<userId>" - нэвтэрсэн хэрэглэгч нууц үгээ солих (бүртгэлтэй имэйл рүү)
  password: "нууц үг солих код",
  // "customer-email:<customerId>" - вэбийн зочин имэйлээ солих
  "customer-email": "имэйл баталгаажуулах код",
  // "user-phone:<userId>" / "cust-phone:<customerId>" - нэвтэрсэн хэрэглэгч утсаа баталгаажуулах
  "user-phone": "утас баталгаажуулах код",
  "cust-phone": "утас баталгаажуулах код",
  // "user-phone-new:<userId>" / "cust-phone-new:<customerId>" - нэвтэрсэн хэрэглэгч дугаараа солих
  "user-phone-new": "утасны дугаар солих код",
  "cust-phone-new": "утасны дугаар солих код",
  // "user-forgot:<userId>" - нэвтрэх хуудаснаас нууц үгээ сэргээх
  "user-forgot": "нууц үг сэргээх код",
};
const titleFor = (purpose) =>
  `Cardealer ${subjects[purpose.split(":")[0]] || "баталгаажуулах код"}`;

// --- Имэйл ------------------------------------------------------------------
// Зорилго тус бүрийн тайлбар (байхгүй бол зөвхөн код)
const intros = {
  password:
    "Таны бүртгэлийн нууц үгийг солих хүсэлт ирлээ. Доорх кодыг оруулж баталгаажуулна уу. Хэрэв та хүсэлт гаргаагүй бол нууц үгээ даруй солино уу.",
};
const otpEmailHtml = (code, title, intro) => `
<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;color:#111">
  <p style="color:#888;font-size:13px;margin:0 0 8px">Cardealer</p>
  <h2 style="margin:0 0 12px">${title}</h2>
  ${intro ? `<p style="color:#333;margin:0 0 12px">${intro}</p>` : ""}
  <p style="font-size:32px;font-weight:bold;letter-spacing:8px;margin:0 0 12px">${code}</p>
  <p style="color:#555;margin:0">Код ${OTP_TTL_SECONDS / 60} минутын турш хүчинтэй. Та энэ хүсэлтийг илгээгээгүй бол энэ имэйлийг үл тоомсорлоно уу.</p>
</div>`;

const emailKey = (email, purpose) => `${purpose}:${email}`;

module.exports.sendEmailOtp = (email, purpose) =>
  sendOtp({
    model: emailOtps,
    where: { email, purpose },
    key: emailKey(email, purpose),
    code: newOtp(EMAIL_OTP_LENGTH),
    message: "Код имэйлээр илгээлээ",
    deliver: async (code) => {
      if (!process.env.MAIL_USER_NAME || !process.env.MAIL_USER_PASS) {
        if (process.env.NODE_ENV === "production")
          throw new Error("MAIL_USER_NAME / MAIL_USER_PASS тохируулаагүй");
        console.log(`[dev] ${email} (${purpose}) код: ${code}`);
        return;
      }
      const title = titleFor(purpose);
      const sent = await sendMail(email, {
        subject: `${title}: ${code}`,
        html: otpEmailHtml(code, title, intros[purpose.split(":")[0]]),
      });
      if (!sent) throw new Error("Имэйл хаяг буруу байна");
    },
  });

module.exports.verifyEmailOtp = (email, purpose, code) =>
  verifyOtp({
    model: emailOtps,
    where: { email, purpose },
    key: emailKey(email, purpose),
    code,
  });

// --- Утас (SMS) -------------------------------------------------------------
// Код үргэлж санамсаргүй. SMS холбогдоогүй үед (helper/smsHelper.js, SMS_GATEWAY_TOKEN хоосон)
// production-д код илгээхгүй (алдаа буцаана), dev орчинд кодыг консолд хэвлэнэ.
const phoneKey = (phonenumber, purpose) => `phone:${purpose}:${phonenumber}`;

module.exports.sendPhoneOtp = async (phonenumber, purpose) => {
  const sms = isSmsConfigured();
  if (!sms && process.env.NODE_ENV === "production")
    return {
      success: false,
      data: null,
      message: "SMS үйлчилгээ одоогоор ажиллахгүй байна",
    };
  return sendOtp({
    model: phoneOtps,
    where: { phonenumber, purpose },
    key: phoneKey(phonenumber, purpose),
    code: newOtp(PHONE_OTP_LENGTH),
    message: "Код SMS-ээр илгээлээ",
    deliver: async (code) => {
      if (!sms) {
        console.log(
          `[dev, sms холбогдоогүй] ${phonenumber} (${purpose}) код: ${code}`,
        );
        return;
      }
      await sendSms(phonenumber, `${titleFor(purpose)}: ${code}`);
    },
  });
};

module.exports.verifyPhoneOtp = (phonenumber, purpose, code) =>
  verifyOtp({
    model: phoneOtps,
    where: { phonenumber, purpose },
    key: phoneKey(phonenumber, purpose),
    code,
  });

// Кодоор баталгаажсан имэйлийг бусад бүртгэлээс (customers, users) хасна - имэйл давхардахгүй,
// эзэмшигч нь кодоор нотлогдсон тул хуучин бүртгэлээс шууд чөлөөлнө. Өөрийн бүртгэлийг алгасна.
module.exports.releaseEmail = async (
  email,
  { customerId, userId } = {},
  transaction,
) => {
  await customers.update(
    { email: null },
    {
      where: { email, ...(customerId && { id: { [op.ne]: customerId } }) },
      transaction,
    },
  );
  await users.update(
    { email: null },
    {
      where: { email, ...(userId && { id: { [op.ne]: userId } }) },
      transaction,
    },
  );
};

// --- Нэвтэрсэн хэрэглэгч өөрийн утсаа баталгаажуулах -----------------------
// model: users | customers. Баталгаажуулаагүй бол phone_verify_deadline-ийн дараа users блоклогдоно, customers устна
// (helper/phoneVerifyHelper.js). Код хэрэглэгч бүрт тусдаа (purpose = "<prefix>:<id>").
const findForVerify = (model, id) =>
  model.findOne({
    where: { id, status: "active" },
    attributes: ["id", "phonenumber", "phone_verified_at", "role"].filter(
      (f) => model.rawAttributes[f],
    ),
  });

module.exports.sendPhoneVerify = async (model, prefix, id) => {
  const me = await findForVerify(model, id);
  if (!me)
    return {
      success: false,
      data: null,
      message: "Хэрэглэгчийн мэдээлэл олдсонгүй",
    };
  if (!/^\d{8}$/.test(me.phonenumber || ""))
    return {
      success: false,
      data: null,
      message: "Утасны дугаараа эхлээд оруулна уу",
    };
  if (me.phone_verified_at)
    return {
      success: false,
      data: null,
      message: "Утас аль хэдийн баталгаажсан байна",
    };
  // SMS-гүйгээр (dev консолын код) "баталгаажуулах" нь утгагүй
  if (!isSmsConfigured())
    return {
      success: false,
      data: null,
      message: "SMS үйлчилгээ одоогоор ажиллахгүй байна",
    };
  return module.exports.sendPhoneOtp(me.phonenumber, `${prefix}:${me.id}`);
};

// Буцаах: { success, message }
module.exports.confirmPhoneVerify = async (model, prefix, id, code, at) => {
  const me = await findForVerify(model, id);
  if (!me)
    return { success: false, message: "Хэрэглэгчийн мэдээлэл олдсонгүй" };
  if (me.phone_verified_at)
    return { success: true, message: "Утас аль хэдийн баталгаажсан байна" };

  const verified = await module.exports.verifyPhoneOtp(
    me.phonenumber,
    `${prefix}:${me.id}`,
    code,
  );
  if (!verified.success) return verified;

  // hook phone_verify_deadline-ийг null болгоно
  await me.update({ phone_verified_at: at, updated_at: at });
  return { success: true, message: "Утас баталгаажлаа" };
};

// --- Нэвтэрсэн хэрэглэгч утасны дугаараа солих ------------------------------
// Шинэ дугаар руу код илгээж, кодоор баталгаажсаны дараа л солино. prefix: "user-phone-new" | "cust-phone-new".
// Кодоор нотлогдсон тул тухайн хүснэгтэд уг дугаарыг ашиглаж байсан бусад бүртгэлийг шууд блоклоно:
// төлөв "blocked" (нэвтэрч чадахгүй), дугаар нь null (давхардахгүй). Блоклогдсоныг автоматаар устгахгүй - админ шийднэ.
const blockPhoneOwners = async (
  model,
  phonenumber,
  exceptId,
  by,
  at,
  transaction,
) => {
  const others = await model.findAll({
    where: {
      phonenumber,
      status: { [op.ne]: "deleted" },
      id: { [op.ne]: exceptId },
    },
    attributes: ["id", "status"],
    raw: true,
    transaction,
  });
  if (!others.length) return;
  await model.update(
    {
      phonenumber: null,
      status: "blocked",
      phone_verified_at: null,
      phone_verify_deadline: null,
      updated_by: by,
      updated_at: at,
    },
    { where: { id: others.map((o) => o.id) }, transaction, hooks: false },
  );
  for (const other of others)
    await saveLog(
      {
        object_name: model.name,
        object_id: other.id,
        log_action: "blocked",
        log_action_mn:
          "Утасны дугаараа өөр бүртгэлд баталгаажуулсан тул блоклогдсон",
        modify_data: JSON.stringify({ phonenumber, status: other.status }),
        created_by: by,
        created_at: at,
      },
      transaction,
    );
};

module.exports.sendPhoneChange = async (model, prefix, id, phonenumber) => {
  const me = await findForVerify(model, id);
  if (!me)
    return {
      success: false,
      data: null,
      message: "Хэрэглэгчийн мэдээлэл олдсонгүй",
    };
  if (me.phonenumber === phonenumber)
    return {
      success: false,
      data: null,
      message: "Одоогийн дугаартай ижил байна",
    };
  return module.exports.sendPhoneOtp(phonenumber, `${prefix}:${me.id}`);
};

// Буцаах: { success, message }
module.exports.confirmPhoneChange = async (
  model,
  prefix,
  id,
  phonenumber,
  code,
  at,
) => {
  const me = await findForVerify(model, id);
  if (!me)
    return { success: false, message: "Хэрэглэгчийн мэдээлэл олдсонгүй" };

  const verified = await module.exports.verifyPhoneOtp(
    phonenumber,
    `${prefix}:${me.id}`,
    code,
  );
  if (!verified.success) return verified;

  const t = await model.sequelize.transaction();
  try {
    await blockPhoneOwners(model, phonenumber, me.id, id, at, t);
    // SMS кодоор солисон бол шинэ дугаар баталгаажсан (SMS холбогдоогүй dev орчинд үгүй - hook дахин баталгаажуулах хугацаа өгнө)
    await me.update(
      {
        phonenumber,
        phone_verified_at: isSmsConfigured() ? at : null,
        updated_by: id,
        updated_at: at,
      },
      { transaction: t },
    );
    await saveLog(
      {
        object_name: model.name,
        object_id: me.id,
        log_action: "phone_changed",
        log_action_mn: "Утасны дугаар солисон",
        modify_data: JSON.stringify({ phonenumber }),
        created_by: id,
        created_at: at,
      },
      t,
    );
    await t.commit();
  } catch (error) {
    await t.rollback();
    throw error;
  }
  return { success: true, message: "Утасны дугаар солигдлоо" };
};
