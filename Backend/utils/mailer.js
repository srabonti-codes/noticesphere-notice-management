import nodemailer from "nodemailer";

const getTransporter = () => {
    const { GMAIL_USER, GMAIL_PASS } = process.env;
    if (!GMAIL_USER || !GMAIL_PASS) {
        throw new Error("Environment variables GMAIL_USER and GMAIL_PASS must be set.");
    }
    return {
        transporter: nodemailer.createTransport({
            service: "gmail",
            auth: { user: GMAIL_USER, pass: GMAIL_PASS },
            secure: true,
        }),
        from: GMAIL_USER,
    };
};

export async function sendOtpEmail(email, otp) {
    const { transporter, from } = getTransporter();
    const mailOptions = {
        from: `"NoticeSphere Academic Portal" <${from}>`,
        to: email,
        subject: "Your One-Time Password (OTP)",
        text: `Hello,

Your OTP code is: ${otp}

This code is valid for 10 minutes. If you did not request this, please ignore this email.

Thank you,
NoticeSphere Team`,
        html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <h2 style="color: #0056b3;">NoticeSphere OTP Verification</h2>
            <p>Hello,</p>
            <p>Your one-time password (OTP) is: <strong>${otp}</strong></p>
            <p>This OTP is valid for the next 10 minutes. Please do not share it with anyone.</p>
            <p>If you did not request this OTP, kindly ignore this email.</p>
            <br/>
            <p style="font-size: 0.9em; color: #555;">NoticeSphere Academic Portal</p>
        </div>
        `,
    };

    try {
        await transporter.sendMail(mailOptions);
        console.log(`OTP email successfully sent to ${email}`);
    } catch (error) {
        console.error("Failed to send OTP email:", error);
        throw new Error("Unable to send OTP email. Please try again later.");
    }
}
