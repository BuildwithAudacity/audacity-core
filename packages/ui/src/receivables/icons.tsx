import type { SVGProps } from 'react';

export type IconSize = 's14' | 's18' | 's24' | 's32';

interface IconProps extends SVGProps<SVGSVGElement> {
  size?: IconSize;
}

function Ph({ size, className, children, ...rest }: IconProps) {
  const cls = ['ph', size ?? '', className ?? ''].filter(Boolean).join(' ');
  return (
    <svg className={cls} viewBox="0 0 256 256" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  strokeWidth: 16,
};

export function IconOverview(props: IconProps) {
  return (
    <Ph {...props}>
      <rect x="48" y="48" width="64" height="64" rx="8" {...stroke} />
      <rect x="144" y="48" width="64" height="64" rx="8" {...stroke} />
      <rect x="48" y="144" width="64" height="64" rx="8" {...stroke} />
      <rect x="144" y="144" width="64" height="64" rx="8" {...stroke} />
    </Ph>
  );
}

export function IconPools(props: IconProps) {
  return (
    <Ph {...props}>
      <polyline points="32 176 128 232 224 176" {...stroke} />
      <polyline points="32 128 128 184 224 128" {...stroke} />
      <polygon points="32 80 128 136 224 80 128 24 32 80" {...stroke} />
    </Ph>
  );
}

export function IconMove(props: IconProps) {
  return (
    <Ph {...props}>
      <polyline points="112 176 80 208 48 176" {...stroke} />
      <line x1="80" y1="48" x2="80" y2="208" {...stroke} />
      <polyline points="144 80 176 48 208 80" {...stroke} />
      <line x1="176" y1="208" x2="176" y2="48" {...stroke} />
    </Ph>
  );
}

export function IconClock(props: IconProps) {
  return (
    <Ph {...props}>
      <circle cx="128" cy="128" r="96" {...stroke} />
      <polyline points="128 72 128 128 184 128" {...stroke} />
    </Ph>
  );
}

export function IconTrack(props: IconProps) {
  return (
    <Ph {...props}>
      <polyline points="224 208 32 208 32 48" {...stroke} />
      <polyline points="224 96 160 152 96 104 32 160" {...stroke} />
    </Ph>
  );
}

export function IconSettings(props: IconProps) {
  return (
    <Ph {...props}>
      <circle cx="128" cy="128" r="40" {...stroke} />
      <path
        d="M41.43,178.09A99.14,99.14,0,0,1,31.36,153.8l16.78-21a81.59,81.59,0,0,1,0-9.64l-16.77-21a99.43,99.43,0,0,1,10.05-24.3l26.71-3a81,81,0,0,1,6.81-6.81l3-26.7A99.14,99.14,0,0,1,102.2,31.36l21,16.78a81.59,81.59,0,0,1,9.64,0l21-16.77a99.43,99.43,0,0,1,24.3,10.05l3,26.71a81,81,0,0,1,6.81,6.81l26.7,3a99.14,99.14,0,0,1,10.07,24.29l-16.78,21a81.59,81.59,0,0,1,0,9.64l16.77,21a99.43,99.43,0,0,1-10,24.3l-26.71,3a81,81,0,0,1-6.81,6.81l-3,26.7a99.14,99.14,0,0,1-24.29,10.07l-21-16.78a81.59,81.59,0,0,1-9.64,0l-21,16.77a99.43,99.43,0,0,1-24.3-10l-3-26.71a81,81,0,0,1-6.81-6.81Z"
        {...stroke}
      />
    </Ph>
  );
}

export function IconHelp(props: IconProps) {
  return (
    <Ph {...props}>
      <circle cx="128" cy="180" r="12" fill="currentColor" />
      <path d="M128,144v-8c17.67,0,32-12.54,32-28s-14.33-28-32-28S96,92.54,96,108v4" {...stroke} />
      <circle cx="128" cy="128" r="96" {...stroke} />
    </Ph>
  );
}

export function IconBell(props: IconProps) {
  return (
    <Ph {...props}>
      <path d="M96,192a32,32,0,0,0,64,0" {...stroke} />
      <path
        d="M56,104a72,72,0,0,1,144,0c0,35.82,8.3,64.6,14.9,76A8,8,0,0,1,208,192H48a8,8,0,0,1-6.88-12C47.71,168.6,56,139.81,56,104Z"
        {...stroke}
      />
    </Ph>
  );
}

export function IconArrowRight(props: IconProps) {
  return (
    <Ph {...props}>
      <line x1="40" y1="128" x2="216" y2="128" {...stroke} />
      <polyline points="144 56 216 128 144 200" {...stroke} />
    </Ph>
  );
}

export function IconArrowLeft(props: IconProps) {
  return (
    <Ph {...props}>
      <line x1="216" y1="128" x2="40" y2="128" {...stroke} />
      <polyline points="112 56 40 128 112 200" {...stroke} />
    </Ph>
  );
}

export function IconCaretRight(props: IconProps) {
  return (
    <Ph {...props}>
      <polyline points="96 48 176 128 96 208" {...stroke} />
    </Ph>
  );
}

export function IconWallet(props: IconProps) {
  return (
    <Ph {...props}>
      <path
        d="M40,56V184a16,16,0,0,0,16,16H216a8,8,0,0,0,8-8V80a8,8,0,0,0-8-8H56A16,16,0,0,1,40,56h0A16,16,0,0,1,56,40H192"
        {...stroke}
      />
      <circle cx="180" cy="132" r="12" fill="currentColor" />
    </Ph>
  );
}

export function IconLock(props: IconProps) {
  return (
    <Ph {...props}>
      <rect x="40" y="88" width="176" height="128" rx="8" {...stroke} />
      <path d="M88,88V56a40,40,0,0,1,80,0V88" {...stroke} />
    </Ph>
  );
}

export function IconIdCard(props: IconProps) {
  return (
    <Ph {...props}>
      <line x1="152" y1="112" x2="192" y2="112" {...stroke} />
      <line x1="152" y1="144" x2="192" y2="144" {...stroke} />
      <rect x="32" y="48" width="192" height="160" rx="8" {...stroke} />
      <circle cx="96" cy="120" r="24" {...stroke} />
      <path d="M64,168c3.55-13.8,17.09-24,32-24s28.46,10.19,32,24" {...stroke} />
    </Ph>
  );
}

export function IconAlertCircle(props: IconProps) {
  return (
    <Ph {...props}>
      <circle cx="128" cy="128" r="96" fill="none" stroke="currentColor" strokeMiterlimit="10" strokeWidth={16} />
      <line x1="128" y1="136" x2="128" y2="80" {...stroke} />
      <circle cx="128" cy="172" r="12" fill="currentColor" />
    </Ph>
  );
}

export function IconInfo(props: IconProps) {
  return (
    <Ph {...props}>
      <circle cx="128" cy="128" r="96" {...stroke} />
      <path d="M120,120a8,8,0,0,1,8,8v40a8,8,0,0,0,8,8" {...stroke} />
      <circle cx="124" cy="84" r="12" fill="currentColor" />
    </Ph>
  );
}

export function IconExternal(props: IconProps) {
  return (
    <Ph {...props}>
      <polyline points="216 104 215.99 40.01 152 40" {...stroke} />
      <line x1="136" y1="120" x2="216" y2="40" {...stroke} />
      <path d="M184,136v72a8,8,0,0,1-8,8H48a8,8,0,0,1-8-8V80a8,8,0,0,1,8-8h72" {...stroke} />
    </Ph>
  );
}

export function IconReceipt(props: IconProps) {
  return (
    <Ph {...props}>
      <line x1="80" y1="104" x2="176" y2="104" {...stroke} />
      <line x1="80" y1="136" x2="176" y2="136" {...stroke} />
      <path d="M32,208V56a8,8,0,0,1,8-8H216a8,8,0,0,1,8,8V208l-32-16-32,16-32-16L96,208,64,192Z" {...stroke} />
    </Ph>
  );
}

export function IconClose(props: IconProps) {
  return (
    <Ph {...props}>
      <line x1="200" y1="56" x2="56" y2="200" {...stroke} />
      <line x1="200" y1="200" x2="56" y2="56" {...stroke} />
    </Ph>
  );
}

export function IconCopy(props: IconProps) {
  return (
    <Ph {...props}>
      <polyline points="168 168 216 168 216 40 88 40 88 88" {...stroke} />
      <rect x="40" y="88" width="128" height="128" {...stroke} />
    </Ph>
  );
}

export function IconDownload(props: IconProps) {
  return (
    <Ph {...props}>
      <line x1="128" y1="144" x2="128" y2="32" {...stroke} />
      <polyline points="216 144 216 208 40 208 40 144" {...stroke} />
      <polyline points="168 104 128 144 88 104" {...stroke} />
    </Ph>
  );
}

export function IconSignOut(props: IconProps) {
  return (
    <Ph {...props}>
      <polyline points="112 40 48 40 48 216 112 216" {...stroke} />
      <line x1="112" y1="128" x2="224" y2="128" {...stroke} />
      <polyline points="184 88 224 128 184 168" {...stroke} />
    </Ph>
  );
}

export function IconPlus(props: IconProps) {
  return (
    <Ph {...props}>
      <line x1="40" y1="128" x2="216" y2="128" {...stroke} />
      <line x1="128" y1="40" x2="128" y2="216" {...stroke} />
    </Ph>
  );
}

export function IconCalendar(props: IconProps) {
  return (
    <Ph {...props}>
      <rect x="40" y="40" width="176" height="176" rx="8" {...stroke} />
      <line x1="176" y1="24" x2="176" y2="56" {...stroke} />
      <line x1="80" y1="24" x2="80" y2="56" {...stroke} />
      <line x1="40" y1="88" x2="216" y2="88" {...stroke} />
    </Ph>
  );
}

export function IconTruck(props: IconProps) {
  return (
    <Ph {...props}>
      <path d="M184,80h42.58A8,8,0,0,1,234,85l14,35" {...stroke} />
      <line x1="24" y1="144" x2="184" y2="144" {...stroke} />
      <circle cx="192" cy="192" r="24" {...stroke} />
      <circle cx="80" cy="192" r="24" {...stroke} />
      <line x1="168" y1="192" x2="104" y2="192" {...stroke} />
      <path d="M184,120h64v64a8,8,0,0,1-8,8H216" {...stroke} />
      <path d="M56,192H32a8,8,0,0,1-8-8V72a8,8,0,0,1,8-8H184V169.37" {...stroke} />
    </Ph>
  );
}

export function IconSealCheck(props: IconProps) {
  return (
    <Ph {...props}>
      <path
        d="M54.46,201.54c-9.2-9.2-3.1-28.53-7.78-39.85C41.82,150,24,140.5,24,128s17.82-22,22.68-33.69C51.36,83,45.26,63.66,54.46,54.46S83,51.36,94.31,46.68C106.05,41.82,115.5,24,128,24S150,41.82,161.69,46.68c11.32,4.68,30.65-1.42,39.85,7.78s3.1,28.53,7.78,39.85C214.18,106.05,232,115.5,232,128S214.18,150,209.32,161.69c-4.68,11.32,1.42,30.65-7.78,39.85s-28.53,3.1-39.85,7.78C150,214.18,140.5,232,128,232s-22-17.82-33.69-22.68C83,204.64,63.66,210.74,54.46,201.54Z"
        {...stroke}
      />
      <polyline points="88 136 112 160 168 104" {...stroke} />
    </Ph>
  );
}

export function IconHandCoins(props: IconProps) {
  return (
    <Ph {...props}>
      <circle cx="204" cy="84" r="28" {...stroke} />
      <path d="M48,208H16a8,8,0,0,1-8-8V160a8,8,0,0,1,8-8H48" {...stroke} />
      <path
        d="M112,160h32l67-15.41a16.61,16.61,0,0,1,21,16h0a16.59,16.59,0,0,1-9.18,14.85L184,192l-64,16H48V152l25-25a24,24,0,0,1,17-7H140a20,20,0,0,1,20,20h0a20,20,0,0,1-20,20Z"
        {...stroke}
      />
      <path d="M176,85.29A28,28,0,1,1,192,58.71" {...stroke} />
    </Ph>
  );
}

export function IconCycle(props: IconProps) {
  return (
    <Ph {...props}>
      <polyline points="168 96 216 96 216 48" {...stroke} />
      <path d="M216,96,187.72,67.72A88,88,0,0,0,64,67" {...stroke} />
      <polyline points="88 160 40 160 40 208" {...stroke} />
      <path d="M40,160l28.28,28.28A88,88,0,0,0,192,189" {...stroke} />
    </Ph>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <Ph {...props}>
      <polyline points="40 144 96 200 224 72" {...stroke} />
    </Ph>
  );
}

export function IconCheckCircle(props: IconProps) {
  return (
    <Ph {...props}>
      <polyline points="88 136 112 160 168 104" {...stroke} />
      <circle cx="128" cy="128" r="96" {...stroke} />
    </Ph>
  );
}

export function IconChartBar(props: IconProps) {
  return (
    <Ph {...props}>
      <polyline points="48 208 48 136 96 136" {...stroke} />
      <line x1="224" y1="208" x2="32" y2="208" {...stroke} />
      <polyline points="96 208 96 88 152 88" {...stroke} />
      <polyline points="152 208 152 40 208 40 208 208" {...stroke} />
    </Ph>
  );
}

export function IconUsers(props: IconProps) {
  return (
    <Ph {...props}>
      <circle cx="84" cy="108" r="52" {...stroke} />
      <path d="M10.23,200a88,88,0,0,1,147.54,0" {...stroke} />
      <path d="M172,160a87.93,87.93,0,0,1,73.77,40" {...stroke} />
      <path d="M152.69,59.7A52,52,0,1,1,172,160" {...stroke} />
    </Ph>
  );
}

export function IconShieldCheck(props: IconProps) {
  return (
    <Ph {...props}>
      <path d="M216,112V56a8,8,0,0,0-8-8H48a8,8,0,0,0-8,8v56c0,96,88,120,88,120S216,208,216,112Z" {...stroke} />
      <polyline points="88 136 112 160 168 104" {...stroke} />
    </Ph>
  );
}

export function IconUpload(props: IconProps) {
  return (
    <Ph {...props}>
      <line x1="128" y1="152" x2="128" y2="32" {...stroke} />
      <polyline points="216 144 216 208 40 208 40 144" {...stroke} />
      <polyline points="88 72 128 32 168 72" {...stroke} />
    </Ph>
  );
}

export function IconFile(props: IconProps) {
  return (
    <Ph {...props}>
      <path d="M200,224H56a8,8,0,0,1-8-8V40a8,8,0,0,1,8-8h96l56,56V216A8,8,0,0,1,200,224Z" {...stroke} />
      <polyline points="152 32 152 88 208 88" {...stroke} />
    </Ph>
  );
}

export function IconFileText(props: IconProps) {
  return (
    <Ph {...props}>
      <path d="M200,224H56a8,8,0,0,1-8-8V40a8,8,0,0,1,8-8h96l56,56V216A8,8,0,0,1,200,224Z" {...stroke} />
      <polyline points="152 32 152 88 208 88" {...stroke} />
      <line x1="96" y1="136" x2="160" y2="136" {...stroke} />
      <line x1="96" y1="168" x2="160" y2="168" {...stroke} />
    </Ph>
  );
}

export function IconSearch(props: IconProps) {
  return (
    <Ph {...props}>
      <circle cx="112" cy="112" r="80" {...stroke} />
      <line x1="168.57" y1="168.57" x2="224" y2="224" {...stroke} />
    </Ph>
  );
}
