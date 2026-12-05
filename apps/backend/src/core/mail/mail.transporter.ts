import nodemailer from 'nodemailer';

const isProduction = process.env.NODE_ENV === 'production';

export const mailTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'localhost',
    port: Number(process.env.SMTP_PORT || 1025),
    secure: isProduction, // TLS need in production (Encrypted) TCP is only for local test (Unencrypted)
    ...(process.env.SMTP_USER? {
        auth:{
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS
        },
    } :{} ), 

    // connection pooling (Instead of making new connetion every time ) -> 5 maxConnection -> per connection -> 100 message
    pool: true,
    maxConnections: 5,
    maxMessages: 100,
    // rateDelta + ratelimte -> 50 message per seconds    
    rateDelta: 1000, 
    rateLimit: 50,
    // Timeout 
    connectionTimeout: 5000,
    greetingTimeout: 5000, // don't wait more then 5 seconds respond 
    socketTimeout:10000
});


export async function verifyMailConnection() : Promise<void> {
    await mailTransporter.verify();
   console.log(
    `[Mail] Pooled SMTP transporter ready (${process.env.SMTP_HOST || 'localhost'}:${process.env.SMTP_PORT || 1025})`
    );
}