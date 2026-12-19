import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import ar from '../i18n/ar';
import en from '../i18n/en';

const saved = localStorage.getItem('language');
i18n.use(initReactI18next).init({
  resources: { ar: { translation: ar }, en: { translation: en } },
  lng: saved === 'en' ? 'en' : 'ar',
  fallbackLng: 'ar',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export function applyDirection(lng: string) {
  const dir = lng === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.dir = dir;
  document.documentElement.lang = lng;
  return dir;
}

export function setLanguage(lng: 'ar' | 'en') {
  localStorage.setItem('language', lng);
  i18n.changeLanguage(lng);
  applyDirection(lng);
}

applyDirection(i18n.language);
export default i18n;
