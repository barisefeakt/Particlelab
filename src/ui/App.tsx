import React, { useEffect, useState } from 'react';
import type { HudSnapshot } from '../sim/types';
import { ControlPanel, type SimControllerApi } from './ControlPanel';
import { LanguageProvider } from './i18n';

export type { SimControllerApi };

export interface AppProps {
  controller: SimControllerApi;
}

export const App: React.FC<AppProps> = ({ controller }) => {
  const [snapshot, setSnapshot] = useState<HudSnapshot>(() => controller.getSnapshot());

  useEffect(() => {
    setSnapshot(controller.getSnapshot());
    return controller.subscribe(setSnapshot);
  }, [controller]);

  return (
    <LanguageProvider>
      <ControlPanel snapshot={snapshot} controller={controller} />
    </LanguageProvider>
  );
};
