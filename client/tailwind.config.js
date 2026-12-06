/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Code"', '"Fira Code"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        vscode: {
          workbench: '#181818',
          editor: '#1F1F1F',
          surface: '#252526',
          hover: '#2A2D2E',
          active: '#37373D',
          border: '#2B2B2B',
          borderStrong: '#3C3C3C',
          accent: '#0078D4',
          accentHover: '#026EC1',
          focus: '#007FD4',
          run: '#16825D',
          runHover: '#1D9A6F',
          text: '#CCCCCC',
          textBright: '#FFFFFF',
          textMuted: '#8C8C8C',
          error: '#F48771',
          warning: '#CCA700',
          success: '#4EC9B0',
        },
      },
    },
  },
  plugins: [],
};
