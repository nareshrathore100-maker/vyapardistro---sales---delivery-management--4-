import React from 'react';
import {
  CreditCard,
  Layout,
  Monitor,
  MousePointerClick,
  Palette,
  RotateCcw,
  Smartphone,
  Type,
} from 'lucide-react';
import {
  DEFAULT_HOME_PAGE_BUILDER_CONFIG,
  HomePageBuilderConfig,
  HomePageThemeColors,
  HomePageThemeFonts,
  HomePageThemeLayout,
} from '../../types/homePageBuilder';

interface HomePageThemeControlsPanelProps {
  theme: HomePageBuilderConfig['theme'];
  onChange: (next: HomePageBuilderConfig['theme']) => void;
}

const FONT_OPTIONS = [
  'Playfair Display',
  'Plus Jakarta Sans',
  'Cormorant Garamond',
  'DM Sans',
  'Inter',
  'Noto Sans Devanagari',
];

const SWATCH_GUIDE = [
  { name: 'Dark Chocolate', hex: '#3B241B' },
  { name: 'Secondary Brown', hex: '#5A3828' },
  { name: 'Deep Brown', hex: '#291810' },
  { name: 'Warm Beige', hex: '#E8D5BD' },
  { name: 'Soft Ivory', hex: '#F6F1E8' },
  { name: 'Pure White', hex: '#FFFFFF' },
  { name: 'Champagne Gold', hex: '#C9A06A' },
  { name: 'Light Gold', hex: '#E5C493' },
  { name: 'Main Text', hex: '#29221E' },
];

interface ColorFieldProps {
  label: string;
  hint?: string;
  value: string;
  onChange: (hex: string) => void;
}

const ColorField: React.FC<ColorFieldProps> = ({ label, hint, value, onChange }) => {
  const safeVal = /^#[0-9A-Fa-f]{6}$/.test(value) ? value : '#3B241B';
  return (
    <div className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-[#F6F1E8] border border-[#E5D8C8]">
      <div className="min-w-0">
        <div className="text-[11px] font-semibold text-[#29221E] truncate">{label}</div>
        {hint && <div className="text-[10px] text-[#786C62] truncate">{hint}</div>}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <input
          type="color"
          value={safeVal}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          aria-label={label}
          className="w-7 h-7 rounded-md border border-[#E5D8C8] bg-white cursor-pointer p-0.5"
        />
        <input
          type="text"
          value={value}
          maxLength={7}
          onChange={(e) => {
            const raw = e.target.value.trim();
            if (/^#[0-9A-Fa-f]{0,6}$/.test(raw) || raw === '') {
              onChange(raw.toUpperCase());
            }
          }}
          onBlur={() => {
            if (!/^#[0-9A-Fa-f]{6}$/.test(value)) onChange(safeVal);
          }}
          className="w-[74px] px-2 py-1 rounded-md border border-[#E5D8C8] bg-white text-[11px] font-mono text-[#29221E] uppercase focus:outline-hidden focus:border-[#3B241B]"
        />
      </div>
    </div>
  );
};

export const HomePageThemeControlsPanel: React.FC<HomePageThemeControlsPanelProps> = ({
  theme,
  onChange,
}) => {
  const setColor = (key: keyof HomePageThemeColors, hex: string) => {
    onChange({
      ...theme,
      colors: {
        ...theme.colors,
        [key]: hex,
      },
    });
  };

  const setFont = <K extends keyof HomePageThemeFonts>(key: K, val: HomePageThemeFonts[K]) => {
    onChange({
      ...theme,
      fonts: {
        ...theme.fonts,
        [key]: val,
      },
    });
  };

  const setLayout = <K extends keyof HomePageThemeLayout>(key: K, val: HomePageThemeLayout[K]) => {
    onChange({
      ...theme,
      layout: {
        ...theme.layout,
        [key]: val,
      },
    });
  };

  const resetToDarkChocolateLuxury = () => {
    onChange({
      colors: { ...DEFAULT_HOME_PAGE_BUILDER_CONFIG.theme.colors },
      fonts: { ...DEFAULT_HOME_PAGE_BUILDER_CONFIG.theme.fonts },
      layout: { ...DEFAULT_HOME_PAGE_BUILDER_CONFIG.theme.layout },
    });
  };

  return (
    <div className="space-y-4">
      {/* Monika Dark Chocolate Luxury Identity Banner + Reset */}
      <div className="p-3.5 rounded-xl bg-[#3B241B] text-[#F6F1E8] border border-[#C9A06A]/35 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#E5C493]">
              Approved Brand Identity
            </div>
            <div className="text-xs font-bold mt-0.5">MONIKA – Dark Chocolate Luxury</div>
          </div>
          <button
            type="button"
            onClick={resetToDarkChocolateLuxury}
            className="px-2.5 py-1.5 rounded-lg bg-[#C9A06A] hover:bg-[#E5C493] text-[#291810] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition"
          >
            <RotateCcw className="w-3 h-3" />
            Reset Palette
          </button>
        </div>

        <div className="grid grid-cols-9 gap-1 pt-1">
          {SWATCH_GUIDE.map((sw) => (
            <div key={sw.name} title={`${sw.name} (${sw.hex})`} className="flex flex-col items-center">
              <span
                className="w-full h-5 rounded border border-white/30"
                style={{ backgroundColor: sw.hex }}
              />
            </div>
          ))}
        </div>
        <p className="text-[10px] text-[#E8D5BD] leading-relaxed">
          Full HEX control for Desktop, Mobile, Header, Hero, Cards, Buttons &amp; Footer. Live preview updates instantly.
        </p>
      </div>

      {/* 1. Desktop & Core Brand Palette */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#3B241B]">
          <Monitor className="w-3.5 h-3.5 text-[#C9A06A]" />
          <span>Desktop &amp; Core Brand Palette</span>
        </div>
        <div className="space-y-1.5">
          <ColorField label="Soft Ivory Background" value={theme.colors.background} onChange={(v) => setColor('background', v)} />
          <ColorField label="Primary Dark Chocolate" value={theme.colors.primary} onChange={(v) => setColor('primary', v)} />
          <ColorField label="Secondary Brown" value={theme.colors.secondary} onChange={(v) => setColor('secondary', v)} />
          <ColorField label="Champagne Gold Accent" hint="CTAs & luxury accents" value={theme.colors.accent} onChange={(v) => setColor('accent', v)} />
          <ColorField label="Section Surface" value={theme.colors.sectionBg} onChange={(v) => setColor('sectionBg', v)} />
          <ColorField label="Muted Warm Beige BG" value={theme.colors.lightGreenBg} onChange={(v) => setColor('lightGreenBg', v)} />
          <ColorField label="Border Colour" value={theme.colors.border} onChange={(v) => setColor('border', v)} />
          <ColorField label="Main Text" value={theme.colors.text} onChange={(v) => setColor('text', v)} />
          <ColorField label="Secondary Text" value={theme.colors.secondaryText} onChange={(v) => setColor('secondaryText', v)} />
          <ColorField label="Heading Colour" value={theme.colors.heading} onChange={(v) => setColor('heading', v)} />
        </div>
      </div>

      {/* 2. Header Settings */}
      <div className="space-y-2 pt-2 border-t border-[#E5D8C8]">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#3B241B]">
          <Layout className="w-3.5 h-3.5 text-[#C9A06A]" />
          <span>Header Settings</span>
        </div>
        <div className="space-y-1.5">
          <ColorField label="Header Background" value={theme.colors.header} onChange={(v) => setColor('header', v)} />
          <ColorField label="Header Text & Nav" value={theme.colors.headerText} onChange={(v) => setColor('headerText', v)} />
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
            <span>Header Height ({theme.layout.headerHeightPx}px)</span>
            <input
              type="range"
              min={56}
              max={110}
              value={theme.layout.headerHeightPx}
              onChange={(e) => setLayout('headerHeightPx', Number(e.target.value))}
              className="w-full accent-[#3B241B]"
            />
          </label>
          <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
            <span>Logo Size ({theme.layout.logoSizePx}px)</span>
            <input
              type="range"
              min={28}
              max={68}
              value={theme.layout.logoSizePx}
              onChange={(e) => setLayout('logoSizePx', Number(e.target.value))}
              className="w-full accent-[#3B241B]"
            />
          </label>
        </div>
        <label className="block text-[11px] font-semibold text-[#29221E] space-y-1">
          <span>Navigation Style</span>
          <select
            value={theme.layout.navigationStyle}
            onChange={(e) =>
              setLayout('navigationStyle', e.target.value as HomePageThemeLayout['navigationStyle'])
            }
            className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs text-[#29221E]"
          >
            <option value="CLASSIC">Classic Inline</option>
            <option value="CENTERED">Centered Nav</option>
            <option value="MINIMAL">Minimal Clean</option>
          </select>
        </label>
      </div>

      {/* 3. Hero Section */}
      <div className="space-y-2 pt-2 border-t border-[#E5D8C8]">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#3B241B]">
          <Palette className="w-3.5 h-3.5 text-[#C9A06A]" />
          <span>Hero Section</span>
        </div>
        <div className="space-y-1.5">
          <ColorField label="Hero Background" value={theme.colors.heroBg} onChange={(v) => setColor('heroBg', v)} />
          <ColorField label="Hero Text & Heading" value={theme.colors.heroText} onChange={(v) => setColor('heroText', v)} />
        </div>
        <label className="block text-[11px] font-semibold text-[#29221E] space-y-1">
          <span>Hero / Banner Height ({theme.layout.bannerHeightPx}px)</span>
          <input
            type="range"
            min={260}
            max={640}
            step={10}
            value={theme.layout.bannerHeightPx}
            onChange={(e) => setLayout('bannerHeightPx', Number(e.target.value))}
            className="w-full accent-[#3B241B]"
          />
        </label>
      </div>

      {/* 4. Product Cards */}
      <div className="space-y-2 pt-2 border-t border-[#E5D8C8]">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#3B241B]">
          <CreditCard className="w-3.5 h-3.5 text-[#C9A06A]" />
          <span>Product Cards</span>
        </div>
        <ColorField label="Product Card BG" value={theme.colors.productCard} onChange={(v) => setColor('productCard', v)} />
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
            <span>Card Radius ({theme.layout.cardRadiusPx}px)</span>
            <input
              type="range"
              min={0}
              max={28}
              value={theme.layout.cardRadiusPx}
              onChange={(e) => setLayout('cardRadiusPx', Number(e.target.value))}
              className="w-full accent-[#3B241B]"
            />
          </label>
          <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
            <span>Image Height ({theme.layout.productImageSizePx}px)</span>
            <input
              type="range"
              min={110}
              max={280}
              step={10}
              value={theme.layout.productImageSizePx}
              onChange={(e) => setLayout('productImageSizePx', Number(e.target.value))}
              className="w-full accent-[#3B241B]"
            />
          </label>
        </div>
        <label className="block text-[11px] font-semibold text-[#29221E] space-y-1">
          <span>Desktop Grid Columns ({theme.layout.gridColumns})</span>
          <input
            type="range"
            min={2}
            max={5}
            value={theme.layout.gridColumns}
            onChange={(e) =>
              setLayout('gridColumns', Number(e.target.value) as 2 | 3 | 4 | 5)
            }
            className="w-full accent-[#3B241B]"
          />
        </label>
      </div>

      {/* 5. Buttons */}
      <div className="space-y-2 pt-2 border-t border-[#E5D8C8]">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#3B241B]">
          <MousePointerClick className="w-3.5 h-3.5 text-[#C9A06A]" />
          <span>Buttons</span>
        </div>
        <div className="space-y-1.5">
          <ColorField label="Primary CTA BG" value={theme.colors.button} onChange={(v) => setColor('button', v)} />
          <ColorField label="Primary CTA Text" value={theme.colors.buttonText} onChange={(v) => setColor('buttonText', v)} />
        </div>
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          {(['SHARP', 'ROUNDED', 'PILL'] as const).map((shape) => (
            <button
              key={shape}
              type="button"
              onClick={() => setLayout('buttonShape', shape)}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                theme.layout.buttonShape === shape
                  ? 'bg-[#3B241B] text-[#F6F1E8] border-[#3B241B]'
                  : 'bg-white text-[#29221E] border-[#E5D8C8] hover:border-[#3B241B]'
              }`}
            >
              {shape}
            </button>
          ))}
        </div>
      </div>

      {/* 6. Promotional Sections & Footer */}
      <div className="space-y-2 pt-2 border-t border-[#E5D8C8]">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#3B241B]">
          <Palette className="w-3.5 h-3.5 text-[#C9A06A]" />
          <span>Schemes &amp; Footer</span>
        </div>
        <div className="space-y-1.5">
          <ColorField label="Schemes Section BG" value={theme.colors.promoBg} onChange={(v) => setColor('promoBg', v)} />
          <ColorField label="Schemes Section Text" value={theme.colors.promoText} onChange={(v) => setColor('promoText', v)} />
          <ColorField label="Footer Background" value={theme.colors.footer} onChange={(v) => setColor('footer', v)} />
          <ColorField label="Footer Main Text" value={theme.colors.footerText} onChange={(v) => setColor('footerText', v)} />
          <ColorField label="Footer Warm Beige" value={theme.colors.footerMuted} onChange={(v) => setColor('footerMuted', v)} />
        </div>
      </div>

      {/* 7. Mobile & Android APK Settings */}
      <div className="space-y-2 pt-2 border-t border-[#E5D8C8]">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#3B241B]">
          <Smartphone className="w-3.5 h-3.5 text-[#C9A06A]" />
          <span>Mobile &amp; Android APK Palette</span>
        </div>
        <div className="space-y-1.5">
          <ColorField label="Mobile Header BG" value={theme.colors.mobileHeaderBg} onChange={(v) => setColor('mobileHeaderBg', v)} />
          <ColorField label="Mobile Bottom Nav BG" value={theme.colors.mobileNavBg} onChange={(v) => setColor('mobileNavBg', v)} />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-[#29221E]">Mobile Product Columns</label>
          <div className="grid grid-cols-2 gap-1.5">
            {([1, 2] as const).map((cols) => (
              <button
                key={cols}
                type="button"
                onClick={() => setLayout('mobileColumns', cols)}
                className={`py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                  theme.layout.mobileColumns === cols
                    ? 'bg-[#3B241B] text-[#F6F1E8] border-[#3B241B]'
                    : 'bg-white text-[#29221E] border-[#E5D8C8]'
                }`}
              >
                {cols} {cols === 1 ? 'Column' : 'Columns'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 8. Typography & Container Spacing */}
      <div className="space-y-2 pt-2 border-t border-[#E5D8C8]">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#3B241B]">
          <Type className="w-3.5 h-3.5 text-[#C9A06A]" />
          <span>Typography &amp; Page Layout</span>
        </div>
        <div className="grid grid-cols-1 gap-2">
          <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
            <span>Heading Font</span>
            <select
              value={theme.fonts.headingFont}
              onChange={(e) => setFont('headingFont', e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs text-[#29221E]"
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </label>
          <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
            <span>Body Font</span>
            <select
              value={theme.fonts.bodyFont}
              onChange={(e) => {
                setFont('bodyFont', e.target.value);
                setFont('fontFamily', e.target.value);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs text-[#29221E]"
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
            <span>Font Size ({theme.fonts.fontSizePx}px)</span>
            <input
              type="range"
              min={12}
              max={19}
              value={theme.fonts.fontSizePx}
              onChange={(e) => setFont('fontSizePx', Number(e.target.value))}
              className="w-full accent-[#3B241B]"
            />
          </label>
          <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
            <span>Section Spacing ({theme.layout.sectionSpacingPx}px)</span>
            <input
              type="range"
              min={12}
              max={80}
              step={4}
              value={theme.layout.sectionSpacingPx}
              onChange={(e) => setLayout('sectionSpacingPx', Number(e.target.value))}
              className="w-full accent-[#3B241B]"
            />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
            <span>Content Width</span>
            <select
              value={theme.layout.contentWidth}
              onChange={(e) =>
                setLayout('contentWidth', e.target.value as HomePageThemeLayout['contentWidth'])
              }
              className="w-full px-2 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs text-[#29221E]"
            >
              <option value="NARROW">Narrow</option>
              <option value="STANDARD">Standard</option>
              <option value="WIDE">Wide</option>
              <option value="FULL">Full Width</option>
            </select>
          </label>
          <label className="text-[11px] font-semibold text-[#29221E] space-y-1">
            <span>Font Weight</span>
            <select
              value={theme.fonts.fontWeight}
              onChange={(e) =>
                setFont('fontWeight', e.target.value as HomePageThemeFonts['fontWeight'])
              }
              className="w-full px-2 py-1.5 rounded-lg border border-[#E5D8C8] bg-white text-xs text-[#29221E]"
            >
              <option value="400">Regular (400)</option>
              <option value="500">Medium (500)</option>
              <option value="600">Semibold (600)</option>
              <option value="700">Bold (700)</option>
            </select>
          </label>
        </div>
      </div>
    </div>
  );
};
