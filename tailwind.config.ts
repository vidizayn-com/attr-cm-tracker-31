import type { Config } from "tailwindcss";

export default {
	darkMode: ["class"],
	content: [
		"./pages/**/*.{ts,tsx}",
		"./components/**/*.{ts,tsx}",
		"./app/**/*.{ts,tsx}",
		"./src/**/*.{ts,tsx}",
	],
	prefix: "",
	theme: {
		container: {
			center: true,
			padding: '2rem',
			screens: {
				'2xl': '1400px'
			}
		},
		extend: {
			colors: {
				brand: {
					50: '#fdf3f4', 100: '#fbe4e6', 200: '#f6c9cd', 300: '#eea2a9', 400: '#e2707b',
					500: '#d14652', 600: '#b8303d', 700: '#9d2431', 800: '#82202b', 900: '#6d1f28', 950: '#3d0c12'
				},
				teal: {
					50: '#fdf3f4', 100: '#fbe4e6', 200: '#f6c9cd', 300: '#eea2a9', 400: '#e2707b',
					500: '#d14652', 600: '#b8303d', 700: '#9d2431', 800: '#82202b', 900: '#6d1f28', 950: '#3d0c12'
				},
				cyan: {
					50: '#fdf3f4', 100: '#fbe4e6', 200: '#f6c9cd', 300: '#eea2a9', 400: '#e2707b',
					500: '#d14652', 600: '#b8303d', 700: '#9d2431', 800: '#82202b', 900: '#6d1f28', 950: '#3d0c12'
				},
				border: 'hsl(var(--border))',
				input: 'hsl(var(--input))',
				ring: 'hsl(var(--ring))',
				background: 'hsl(var(--background))',
				foreground: 'hsl(var(--foreground))',
				primary: {
					DEFAULT: 'hsl(var(--primary))',
					hover: 'hsl(var(--primary-hover))',
					soft: 'hsl(var(--primary-soft))',
					foreground: 'hsl(var(--primary-foreground))'
				},
				status: {
					overdue: 'hsl(var(--status-overdue))',
					'overdue-bg': 'hsl(var(--status-overdue-bg))',
					'overdue-border': 'hsl(var(--status-overdue-border))',
					due: 'hsl(var(--status-due))',
					'due-bg': 'hsl(var(--status-due-bg))',
					'due-border': 'hsl(var(--status-due-border))',
					ok: 'hsl(var(--status-ok))',
					'ok-bg': 'hsl(var(--status-ok-bg))',
					'ok-border': 'hsl(var(--status-ok-border))',
					none: 'hsl(var(--status-none))',
					'none-bg': 'hsl(var(--status-none-bg))',
					'none-border': 'hsl(var(--status-none-border))'
				},
				secondary: {
					DEFAULT: 'hsl(var(--secondary))',
					foreground: 'hsl(var(--secondary-foreground))'
				},
				destructive: {
					DEFAULT: 'hsl(var(--destructive))',
					foreground: 'hsl(var(--destructive-foreground))'
				},
				muted: {
					DEFAULT: 'hsl(var(--muted))',
					foreground: 'hsl(var(--muted-foreground))'
				},
				accent: {
					DEFAULT: 'hsl(var(--accent))',
					foreground: 'hsl(var(--accent-foreground))'
				},
				popover: {
					DEFAULT: 'hsl(var(--popover))',
					foreground: 'hsl(var(--popover-foreground))'
				},
				card: {
					DEFAULT: 'hsl(var(--card))',
					foreground: 'hsl(var(--card-foreground))'
				},
				sidebar: {
					DEFAULT: 'hsl(var(--sidebar-background))',
					foreground: 'hsl(var(--sidebar-foreground))',
					primary: 'hsl(var(--sidebar-primary))',
					'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
					accent: 'hsl(var(--sidebar-accent))',
					'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
					border: 'hsl(var(--sidebar-border))',
					ring: 'hsl(var(--sidebar-ring))'
				}
			},
			// Small radii only: the legacy xl/2xl/3xl classes used across the app are
			// capped here so no surface reads as a soft bubble.
			borderRadius: {
				'3xl': '10px',
				'2xl': '8px',
				xl: '8px',
				lg: 'var(--radius)',
				md: 'calc(var(--radius) - 2px)',
				sm: 'calc(var(--radius) - 4px)'
			},
			// Decorative glass blur is retired app-wide.
			backdropBlur: {
				none: '0', sm: '0', DEFAULT: '0', md: '0', lg: '0', xl: '0', '2xl': '0', '3xl': '0'
			},
			boxShadow: {
				overlay: '0 8px 24px -6px rgb(15 23 42 / 0.16), 0 2px 6px -2px rgb(15 23 42 / 0.08)'
			},
			keyframes: {
				'accordion-down': {
					from: {
						height: '0'
					},
					to: {
						height: 'var(--radix-accordion-content-height)'
					}
				},
				'accordion-up': {
					from: {
						height: 'var(--radix-accordion-content-height)'
					},
					to: {
						height: '0'
					}
				}
			},
			animation: {
				'accordion-down': 'accordion-down 0.2s ease-out',
				'accordion-up': 'accordion-up 0.2s ease-out'
			}
		}
	},
	plugins: [require("tailwindcss-animate")],
} satisfies Config;
