'use client';

import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useI18n } from '@/lib/i18n';

type ModeToggleProps = {
    currentMode: 'generate' | 'edit';
    onModeChange: (mode: 'generate' | 'edit') => void;
    disabled: boolean;
};

export function ModeToggle({ currentMode, onModeChange, disabled }: ModeToggleProps) {
    const { t } = useI18n();
    return (
        <Tabs
            value={currentMode}
            onValueChange={(value) => onModeChange(value as 'generate' | 'edit')}
            className='w-full shrink-0 sm:w-auto'>
            <TabsList
                aria-label={t('创作模式', 'Creation mode')}
                className='grid h-auto w-full grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/45 p-1'>
                {(['generate', 'edit'] as const).map((value) => (
                    <TabsTrigger
                        key={value}
                        value={value}
                        disabled={disabled}
                        className='h-10 min-w-0 rounded-lg px-2 text-sm text-white/70 transition-colors hover:text-white data-[state=active]:bg-white data-[state=active]:text-black sm:h-8 sm:px-3 dark:data-[state=active]:bg-white dark:data-[state=active]:text-black'>
                        {value === 'generate' ? t('文生图') : t('图生图')}
                    </TabsTrigger>
                ))}
            </TabsList>
        </Tabs>
    );
}
