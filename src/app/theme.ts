import { createTheme, type MantineColorsTuple } from '@mantine/core';

export const BRAND = '#C6FF00';
export const STATUS_COLORS = { risk: '#FF4D4F', attention: '#F5A524', good: '#2DD4BF' } as const;

const lime: MantineColorsTuple = ['#F7FFE0', '#EEFFC2', '#E1FF8A', '#D4FF52', '#CCFF29', '#C6FF00', '#B3E600', '#8FB800', '#6B8A00', '#475C00'];
const dark: MantineColorsTuple = ['#E8E8EA', '#C4C6CC', '#9A9CA3', '#6C6F78', '#2E3138', '#24272D', '#1A1C21', '#111215', '#0C0D0F', '#08090A'];
const danger: MantineColorsTuple = ['#FFE9E9', '#FFD1D1', '#FFA3A4', '#FF7475', '#FF4D4F', '#FF3436', '#FF2426', '#E3151A', '#CB0815', '#B2000F'];
const amber: MantineColorsTuple = ['#FFF6E1', '#FFECCB', '#FFD79A', '#FEC164', '#F5A524', '#F9A21D', '#F89B0D', '#DD8700', '#C47700', '#AA6500'];
const teal: MantineColorsTuple = ['#E3FFFB', '#CCFCF5', '#9CF8EA', '#67F3DF', '#2DD4BF', '#24E2CA', '#11DFC5', '#00C6AE', '#00B09A', '#009884'];

export const theme = createTheme({
  primaryColor: 'lime',
  primaryShade: { light: 6, dark: 5 },
  autoContrast: true,
  luminanceThreshold: 0.45,
  colors: { lime, dark, danger, amber, teal },
  fontFamily: 'Tajawal, "Segoe UI", system-ui, sans-serif',
  headings: { fontFamily: 'Tajawal, "Segoe UI", system-ui, sans-serif', fontWeight: '800' },
  defaultRadius: 'md',
  cursorType: 'pointer',
  fontSizes: { xs: '12px', sm: '13.5px', md: '15px', lg: '17px', xl: '20px' },
  components: {
    Button: { defaultProps: { fw: 700 } },
    Paper: { defaultProps: { bg: 'dark.6', withBorder: true } },
    Card: { defaultProps: { bg: 'dark.6', withBorder: true } },
    Modal: { defaultProps: { centered: true, overlayProps: { blur: 3, backgroundOpacity: 0.55 }, transitionProps: { transition: 'pop', duration: 180 } } },
    Drawer: { defaultProps: { overlayProps: { blur: 2, backgroundOpacity: 0.45 }, transitionProps: { duration: 220 } } },
    Tooltip: { defaultProps: { withArrow: true, openDelay: 300 } },
    Badge: { defaultProps: { radius: 'sm', fw: 700 } },
  },
});
