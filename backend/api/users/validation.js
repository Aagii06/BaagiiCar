const { body } = require("express-validator");
const validation = require("../../middleware/validation");
const { roles } = require("../../config/constants");
const { isValidEmail } = require("../../helper/mailHelper");

const phonenumberValidation = (message) =>
  body("phonenumber")
    .notEmpty()
    .withMessage(message)
    .isNumeric()
    .withMessage("Утасны дугаар зөвхөн тоо байх ёстой")
    .matches(/^\d{8}$/)
    .withMessage("Утасны дугаарын формат таарахгүй байна");

const passwordConfirmValidation = body("password_confirm").custom(
  (value, { req }) => {
    if (value !== req.body.password)
      throw new Error("Нууц үгийн давталт буруу байна");
    return true;
  },
);

module.exports.saveValidation = [
  phonenumberValidation("Утасны дугаар оруулна уу"),
  body("email")
    .isEmail()
    .optional({ nullable: true, checkFalsy: true })
    .withMessage("И-мэйл формат буруу байна"),
  body("firstname").notEmpty().withMessage("Нэр оруулна уу"),
  body("role")
    .optional({ nullable: true, checkFalsy: true })
    .isIn(Object.values(roles))
    .withMessage("Хэрэглэгчийн эрх буруу байна"),
  body("role")
    .if((value, { req }) => !req.body.id)
    .notEmpty()
    .withMessage("Хэрэглэгчийн эрх сонгоно уу"),
  body("password")
    .if((value, { req }) => !req.body.id)
    .notEmpty()
    .withMessage("Нууц үгээ оруулна уу"),
  body("password_confirm")
    .if((value, { req }) => !req.body.id)
    .custom((value, { req }) => {
      if (value !== req.body.password)
        throw new Error("Нууц үгийн давталт буруу байна");
      return true;
    }),
  validation,
];

// Админ хэрэглэгч нэмэх
module.exports.createValidation = [
  phonenumberValidation("Утасны дугаар оруулна уу"),
  body("email")
    .isEmail()
    .optional({ nullable: true, checkFalsy: true })
    .withMessage("И-мэйл формат буруу байна"),
  body("role")
    .notEmpty()
    .withMessage("Хэрэглэгчийн эрх сонгоно уу")
    .isIn(Object.values(roles))
    .withMessage("Хэрэглэгчийн эрх буруу байна"),
  body("password")
    .notEmpty()
    .withMessage("Нууц үгээ оруулна уу")
    .isLength({ min: 6 })
    .withMessage("Нууц үг хамгийн багадаа 6 тэмдэгт байна"),
  passwordConfirmValidation,
  validation,
];

module.exports.registerValidation = [
  phonenumberValidation("Утасны дугаар оруулна уу"),
  body("firstname").notEmpty().withMessage("Нэр оруулна уу"),
  body("email")
    .isEmail()
    .optional({ nullable: true, checkFalsy: true })
    .withMessage("И-мэйл формат буруу байна"),
  body("password")
    .notEmpty()
    .withMessage("Нууц үгээ оруулна уу")
    .isLength({ min: 6 })
    .withMessage("Нууц үг хамгийн багадаа 6 тэмдэгт байна"),
  passwordConfirmValidation,
  validation,
];

module.exports.changePasswordValidation = [
  body("id").notEmpty().withMessage("Хэрэглэгчийн дугаар хоосон байна"),
  body("password").notEmpty().withMessage("Нууц үгээ оруулна уу"),
  // body("password")
  //   .optional({ nullable: true, checkFalsy: true })
  //   .matches(/(?=.*\d)(?=.*[a-z])(?=.*[A-Z]).{6,}/, "i")
  //   .withMessage(""),
  passwordConfirmValidation,
  validation,
];

// Өөрийн нууц үг солих: хуучин + шинэ + давталт (код илгээх, баталгаажуулах аль алинд)
const passwordChangeFields = [
  body("old_password").notEmpty().withMessage("Хуучин нууц үгээ оруулна уу"),
  body("password")
    .isLength({ min: 6 })
    .withMessage("Нууц үг 6-аас дээш тэмдэгттэй байна"),
  passwordConfirmValidation,
];
module.exports.passwordChangeSendValidation = [
  ...passwordChangeFields,
  validation,
];
module.exports.passwordChangeVerifyValidation = [
  ...passwordChangeFields,
  body("code")
    .trim()
    .matches(/^\d{6}$/)
    .withMessage("6 оронтой код оруулна уу"),
  validation,
];

// Код илгээх: зөвхөн утасны дугаар
module.exports.otpSendValidation = [
  phonenumberValidation("Утасны дугаар оруулна уу"),
  validation,
];

// Кодоор нэвтрэх
module.exports.otpLoginValidation = [
  phonenumberValidation("Утасны дугаар оруулна уу"),
  body("code")
    .notEmpty()
    .withMessage("Баталгаажуулах код оруулна уу")
    .matches(/^\d{4}$/)
    .withMessage("Код 4 оронтой тоо байна"),
  validation,
];

const emailOtpField = () =>
  body("email")
    .trim()
    .toLowerCase()
    .custom((email) => {
      if (!isValidEmail(email)) throw new Error("Имэйл хаяг буруу байна");
      return true;
    });

// Имэйлээр код илгээх
module.exports.emailOtpSendValidation = [emailOtpField(), validation];

// Имэйл + кодоор нэвтрэх
module.exports.emailOtpLoginValidation = [
  emailOtpField(),
  body("code")
    .trim()
    .matches(/^\d{6}$/)
    .withMessage("6 оронтой код оруулна уу"),
  validation,
];

module.exports.loginValidation = [
  phonenumberValidation("Утасны дугаар оруулна уу"),
  body("password").notEmpty().withMessage("Нууц үг оруулна уу"),
  validation,
];

// Нууц үгээ мартсан (нэвтрээгүй)
module.exports.forgotSendValidation = [
  phonenumberValidation("Утасны дугаар оруулна уу"),
  validation,
];
module.exports.forgotVerifyValidation = [
  phonenumberValidation("Утасны дугаар оруулна уу"),
  body("code").trim().notEmpty().withMessage("Код оруулна уу"),
  validation,
];
module.exports.forgotResetValidation = [
  body("reset_token").notEmpty().withMessage("Дахин код авна уу"),
  body("password")
    .isLength({ min: 6 })
    .withMessage("Нууц үг 6-аас дээш тэмдэгттэй байна"),
  passwordConfirmValidation,
  validation,
];
