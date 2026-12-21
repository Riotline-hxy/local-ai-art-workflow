import './globals.css';
import { ThemeProvider } from '@/components/theme-provider';
import { LanguageProvider } from '@/lib/i18n';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'GPT 图片工作台',
    description: '使用 GPT 图片模型生成和编辑图片。',
    icons: {
        icon: (process.env.NEXT_PUBLIC_BASE_PATH || '') + '/favicon.svg'
    }
};

export default function RootLayout({
    children
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang='zh-CN' suppressHydrationWarning>
            <body className='font-sans antialiased'>
                <ThemeProvider attribute='class' defaultTheme='dark' enableSystem={false} disableTransitionOnChange>
                    <LanguageProvider>{children}</LanguageProvider>
                </ThemeProvider>
            </body>
        </html>
    );
}
