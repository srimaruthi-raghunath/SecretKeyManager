import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'SecretKey Console — Local Secret & Expiry Manager',
  description:
    'Local-first secret and API key manager with expiry prioritization and JSON file sync.',
  openGraph: {
    title: 'SecretKey Console — Local Secret & Expiry Manager',
    description:
      'Local-first secret and API key manager with expiry prioritization and JSON file sync.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'SecretKey Console — Local Secret & Expiry Manager',
    description:
      'Local-first secret and API key manager with expiry prioritization and JSON file sync.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="bg-[#F8F9FA] text-[#202124] font-sans antialiased selection:bg-[#D2E3FC] selection:text-[#174EA6]"
      >
        {children}
      </body>
    </html>
  );
}
