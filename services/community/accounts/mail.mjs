const texts = {
  zh_CN: ["BTB 验证码：{code}", "你的 BTB 验证码是：", "10 分钟内有效。不要把它告诉别人。", "如果不是你在操作，忽略这封邮件就行。"],
  en_US: ["Your BTB code: {code}", "Your BTB code is:", "It works for 10 minutes. Do not share it with anyone.", "If you did not ask for this, you can ignore this email."],
  ja_JP: ["BTB の確認コード：{code}", "BTB の確認コードは次のとおりです：", "10 分間有効です。ほかの人に教えないでください。", "心当たりがない場合は、このメールを無視してください。"],
  ko_KR: ["BTB 인증 코드: {code}", "BTB 인증 코드입니다:", "10분 동안 쓸 수 있습니다. 다른 사람에게 알려 주지 마세요.", "직접 요청하지 않았다면 이 메일을 무시하세요."],
  vi_VN: ["Mã BTB của bạn: {code}", "Mã BTB của bạn là:", "Mã có hiệu lực trong 10 phút. Đừng đưa mã cho người khác.", "Nếu bạn không yêu cầu mã này, hãy bỏ qua email."],
  ru_RU: ["Код BTB: {code}", "Ваш код BTB:", "Код действует 10 минут. Никому его не сообщайте.", "Если вы не запрашивали код, просто не обращайте внимания на это письмо."],
  fr_FR: ["Votre code BTB : {code}", "Votre code BTB est :", "Il est valable 10 minutes. Ne le donnez à personne.", "Si vous n'avez rien demandé, ignorez cet e-mail."],
  pt_BR: ["Seu código do BTB: {code}", "Seu código do BTB é:", "Ele vale por 10 minutos. Não passe o código para ninguém.", "Se você não pediu este código, ignore este e-mail."],
};
export const mailLocales = Object.keys(texts);

export function codeMail(locale, code) {
  const [subject, intro, valid, ignore] = texts[locale] ?? texts.en_US;
  return {
    subject: subject.replace("{code}", code),
    text: [intro, code, valid, ignore, "BTB · Beat The Bedrock"].join("\n\n"),
    html:
      `<div style="font-family:sans-serif;font-size:16px;line-height:1.6;color:#141413">` +
      `<p>${intro}</p><p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:16px 0">${code}</p>` +
      `<p>${valid}</p><p style="color:#6b6a65;font-size:14px">${ignore}<br>BTB · Beat The Bedrock</p></div>`,
  };
}

export async function sendCode({ env, http }, { email, locale, code, key }) {
  const response = await http("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: "Bearer " + env.RESEND_API_KEY,
      "Content-Type": "application/json",
      "Idempotency-Key": key,
    },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [email], ...codeMail(locale, code) }),
  });
  if (!response.ok) throw Error("mail " + response.status);
}
