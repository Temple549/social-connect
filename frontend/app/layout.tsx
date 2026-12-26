import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { ThemeKeeper } from '@/components/features/ThemeChoice';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { THEME_SCRIPT } from '@/lib/theme';
import { APP_NAME } from '@/lib/contracts/brand';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: `${APP_NAME} - Social Media Management Platform`,
  description: 'Manage Facebook and Instagram from one workspace. Create content, schedule posts, reply to comments, and monitor performance.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The script below changes the class before React sees it
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className={inter.className}>
        <ThemeKeeper />
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
