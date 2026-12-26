import {applyAppTheme,themeRegistry} from '../../src/lib/appTheme';
window.setVisualTheme=theme=>applyAppTheme(document.documentElement,theme,false);
window.visualThemes=themeRegistry.map(t=>t.id);
window.setVisualTheme('light');
await import('./studyReading.jsx');
