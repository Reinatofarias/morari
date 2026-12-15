// Marca do sistema (white label). Para outro profissional, basta trocar estas
// variáveis no Vercel (e os ícones em public/os/): nada de nome fixo no código.
//   NEXT_PUBLIC_OS_BRAND_NAME         nome do sistema       (padrão: "Matheus OS")
//   NEXT_PUBLIC_OS_PROFESSIONAL_NAME  nome do profissional  (padrão: "Matheus Morari")
//   NEXT_PUBLIC_OS_BRAND_TAGLINE      subtítulo no menu     (padrão: "Consultório")
export const BRAND = {
  name: process.env.NEXT_PUBLIC_OS_BRAND_NAME?.trim() || 'Matheus OS',
  professional: process.env.NEXT_PUBLIC_OS_PROFESSIONAL_NAME?.trim() || 'Matheus Morari',
  tagline: process.env.NEXT_PUBLIC_OS_BRAND_TAGLINE?.trim() || 'Consultório',
  logo: '/os/logo-mark.png',
};

/** Primeiro nome do profissional, para saudações ("Bom dia, Matheus"). */
export const PROFESSIONAL_FIRST_NAME = BRAND.professional.split(' ')[0];
