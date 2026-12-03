import type { Metadata } from 'next';
import Image from 'next/image';
import { Check, X, ShieldCheck, Lock, CalendarDays, Hourglass, Radio, ClipboardList, ScrollText, Users, Mountain, DoorOpen } from 'lucide-react';
import { CRP, WHATSAPP_NUMBER } from '@/lib/constants';
import { BuyButton } from '@/components/sales/BuyButton';
import { TestimonialsSection } from '@/components/sections/TestimonialsSection';
import { KeyArt } from './KeyArt';
import { GreekColumn } from './GreekColumn';
import { MotionRoot, ScrollProgress, Reveal, Stagger, StaggerItem, HeroArt } from './Motion';

// Comunidade Pilares: grupo semanal de formação e partilha para homens.
// Links de checkout da Hotmart (produto 9140381), com o checkout personalizado (checkoutMode=10).
// Se algum ficar vazio, o botão abre o WhatsApp com o plano escolhido.
const SLUG = 'comunidade-pilares';

const PLANS = [
  {
    id: 'anual',
    name: 'Pilar',
    period: 'Anual',
    monthly: '57',
    detail: 'R$ 684 no ano · em até 12x no cartão',
    note: 'O menor valor por mês. Um ano inteiro de treino.',
    featured: true,
    checkoutUrl: 'https://pay.hotmart.com/S108779449W?off=3nqbc2n7&checkoutMode=10',
  },
  {
    id: 'trimestral',
    name: 'Coluna',
    period: 'Trimestral',
    monthly: '77',
    detail: 'R$ 231 a cada 3 meses · em até 3x',
    note: 'Tempo para criar o hábito e sentir a diferença.',
    featured: false,
    checkoutUrl: 'https://pay.hotmart.com/S108779449W?off=tfzff9j1&checkoutMode=10',
  },
  {
    id: 'mensal',
    name: 'Alicerce',
    period: 'Mensal',
    monthly: '97',
    detail: 'R$ 97 por mês',
    note: 'Para quem quer começar mês a mês.',
    featured: false,
    checkoutUrl: 'https://pay.hotmart.com/S108779449W?off=m3qitipt&checkoutMode=10',
  },
];

function planHref(plan: (typeof PLANS)[number]) {
  if (plan.checkoutUrl) return plan.checkoutUrl;
  const msg = `Olá, Dr. Matheus! Quero entrar na Comunidade Pilares como membro fundador, no plano ${plan.name} (${plan.period}).`;
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
}

const SIGNS = [
  'Você chega em casa sem paciência para quem mais ama e depois carrega a culpa.',
  'A cabeça não desliga. Nem no domingo, nem deitado, nem de férias.',
  'Você resolve o problema de todo mundo e não fala do seu com ninguém.',
  'A sua solução para a pressão é trabalhar mais. E você afunda mais, como carro atolado acelerando na lama.',
  'Por fora está tudo em ordem. Por dentro você sabe que alguma coisa está trincando.',
];

const STACK = [
  {
    title: 'Encontro semanal ao vivo',
    text: 'De 1h a 1h30, toda semana, conduzido pelo Dr. Matheus. Primeiro a formação, com um tema trabalhado a fundo. Depois a partilha, entre homens que carregam o mesmo peso.',
  },
  {
    title: 'Mapeamento de entrada',
    text: 'Antes do primeiro encontro você responde um questionário de anamnese. O Dr. Matheus lê o seu, entende quem você é e qual é a sua dor. Você não entra como mais um.',
  },
  {
    title: 'Manual do Pilar',
    text: 'As regras, o funcionamento e o que pode e não pode no grupo, por escrito. Todo homem sabe onde está pisando desde o primeiro dia.',
  },
  {
    title: 'Grupo fechado de membros',
    text: 'Um espaço entre os encontros para manter a irmandade de pé durante a semana, não só uma vez por semana.',
  },
  {
    title: 'Corpo, mente e espírito',
    text: 'A mente é o centro. Mente forte sustenta o corpo e vira terreno fértil para o espírito. Os temas trabalham as três frentes, porque o pilar não se sustenta em uma só.',
  },
  {
    title: 'Caminho para o individual',
    text: 'Se surgir uma questão que pede atenção individual, você já está perto de quem pode te acompanhar. O grupo é a porta de entrada, não o limite.',
  },
];

const STEPS = [
  { title: 'Escolha o seu plano', text: 'Você assina e garante a sua entrada como membro fundador.' },
  { title: 'Responda o mapeamento', text: 'O questionário de entrada chega logo depois da confirmação.' },
  { title: 'Entre no grupo e leia o manual', text: 'Você é adicionado ao grupo de membros e recebe o Manual do Pilar.' },
  { title: 'Primeiro encontro em janeiro', text: 'Os encontros semanais começam em janeiro de 2027.' },
];

const FOR_WHOM = [
  'Você sustenta uma casa, uma família ou uma empresa e sente o peso disso.',
  'Você está cansado de resolver tudo sozinho.',
  'Você quer crescer como pai, marido e líder, sem abandonar o que construiu.',
  'Você está disposto a aparecer toda semana e fazer a sua parte.',
];

const NOT_FOR = [
  'Quem procura fórmula pronta, motivação de palco ou discurso de “alfa”.',
  'Quem quer só assistir e nunca se expor.',
  'Quem está em crise aguda e precisa de atendimento individual agora.',
];

const FAQ = [
  {
    q: 'Isso é terapia em grupo?',
    a: 'Não. A Comunidade Pilares é um grupo de formação e partilha conduzido por um psicólogo. Não substitui o atendimento individual. Se você precisar dele, o Dr. Matheus também atende online.',
  },
  {
    q: 'Quando começa?',
    a: 'Os encontros começam em janeiro de 2027. Quem assina agora entra como membro fundador e já faz o mapeamento de entrada antes do primeiro encontro.',
  },
  {
    q: 'Como são os encontros?',
    a: 'Online e ao vivo, uma vez por semana, com duração de 1h a 1h30. O dia e o horário fixos são avisados no grupo antes do primeiro encontro.',
  },
  {
    q: 'O que eu falo lá fica lá?',
    a: 'Sim. O sigilo do que é partilhado é regra do grupo e está no Manual do Pilar.',
  },
  {
    q: 'O preço de fundador vai voltar depois?',
    a: 'Não. Os valores desta página são uma condição exclusiva para quem entra como membro fundador, antes do primeiro encontro. Depois disso, a entrada na comunidade será por outro valor.',
  },
  {
    q: 'Como funciona a renovação?',
    a: 'A assinatura renova ao fim do período escolhido. Se quiser sair, é só cancelar antes da renovação.',
  },
  {
    q: 'Ficou alguma dúvida?',
    a: 'Chame no WhatsApp antes de assinar. A resposta vem da equipe do Dr. Matheus.',
  },
];

export const metadata: Metadata = {
  title: 'Comunidade Pilares | Dr. Matheus Morari',
  description:
    'Encontros semanais ao vivo para homens que sustentam família, empresa e pressão. Formação e partilha conduzidas pelo psicólogo Matheus Morari.',
  robots: { index: false },
  openGraph: {
    title: 'Comunidade Pilares',
    description: 'Você sustenta a casa. Quem sustenta você?',
    images: ['/assets/images/f6.jpeg'],
    type: 'website',
  },
};

const GOLD = '#C9A84C';

const STACK_ICONS = [Radio, ClipboardList, ScrollText, Users, Mountain, DoorOpen];

function Eyebrow({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <p className={`flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.22em] ${dark ? 'text-[#A67C52]' : 'text-[var(--accent)]'}`}>
      <span className="h-px w-8 bg-current" />
      {children}
    </p>
  );
}

export default function ComunidadePilaresPage() {
  return (
    <main style={{ '--accent': GOLD } as React.CSSProperties} className="min-h-screen bg-[#0B0B0C] text-[#F5F0EB]">
      <MotionRoot>
      <ScrollProgress />
      {/* Barra superior */}
      <header className="border-b border-white/5">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="relative h-9 w-40">
            <Image
              src="/assets/branding/logo-horizontal-nobg-cropped.png"
              alt="Dr. Matheus Morari"
              fill
              className="object-contain object-left"
              priority
            />
          </div>
          <span className="hidden items-center gap-2 text-xs text-white/50 sm:flex">
            <Lock size={12} /> Compra segura
          </span>
        </div>
      </header>

      {/* 1. Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[620px] bg-[radial-gradient(ellipse_at_top,var(--accent)_0%,transparent_65%)] opacity-[0.16]" />
        <GreekColumn className="pointer-events-none absolute -left-10 top-10 h-[760px] opacity-[0.14] sm:left-[2%] lg:left-[6%]" />
        <GreekColumn className="pointer-events-none absolute -right-10 top-10 h-[760px] opacity-[0.14] sm:right-[2%] lg:right-[6%]" />
        <div className="relative mx-auto max-w-5xl px-6 pb-20 pt-14 text-center md:pt-20">
          <Reveal y={18}>
            <p className="text-xs font-semibold uppercase tracking-[0.42em] text-[var(--accent)]">Comunidade</p>
            <p className="mt-2 bg-[linear-gradient(110deg,#8E6F2E_0%,#C9A84C_30%,#F7E6B0_45%,#C9A84C_60%,#8E6F2E_100%)] bg-[length:250%_100%] bg-clip-text font-display text-[4.2rem] font-black leading-[0.95] tracking-tight text-transparent animate-[pilares-shine_7s_ease-in-out_infinite] motion-reduce:animate-none sm:text-8xl md:text-[8.5rem]">
              PILARES
            </p>
            <div className="mx-auto mt-5 flex max-w-xs items-center gap-4 text-[#C9A84C]/70">
              <span className="h-px flex-1 bg-current" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.3em]">Para homens</span>
              <span className="h-px flex-1 bg-current" />
            </div>
          </Reveal>
          <Reveal delay={0.1} y={20}>
            <h1 className="mx-auto mt-8 max-w-3xl font-display text-[2rem] font-bold leading-[1.08] sm:text-4xl md:text-5xl">
              Você sustenta a casa. Quem sustenta você?
            </h1>
          </Reveal>
          <Reveal as="p" delay={0.18} y={16} className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-white/70 sm:text-lg">
            Um encontro por semana entre homens que carregam família, empresa e pressão. Formação e partilha conduzidas
            pelo psicólogo Matheus Morari, para você parar de carregar tudo sozinho.
          </Reveal>
          <Reveal delay={0.26} y={12} className="mt-8 flex flex-col items-center gap-3">
            <BuyButton href="#planos" label="Quero ser membro fundador" slug={SLUG} position="hero" darkText />
            <p className="flex items-center gap-2 text-xs text-white/45">
              <CalendarDays size={12} /> Condição de membro fundador · Primeiro encontro em janeiro de 2027
            </p>
          </Reveal>

          <HeroArt>
            <KeyArt />
          </HeroArt>
        </div>
      </section>

      {/* 2. Dor */}
      <section className="bg-[#F3EEE6] text-[#1A1A1A]">
        <div className="mx-auto max-w-3xl px-6 py-24">
          <Reveal>
          <Eyebrow dark>Todo pilar vive sob pressão</Eyebrow>
          <h2 className="mt-4 font-display text-3xl font-bold leading-tight sm:text-[2.6rem]">
            Por fora, tudo em ordem. Por dentro, a trinca já começou.
          </h2>
          <p className="mt-6 text-lg leading-relaxed text-black/70">
            O pilar segura a estrutura inteira. Se ele cai, o templo cai junto. Não existe homem sem cobrança, sem peso e
            sem gente dependendo dele. O problema não é a pressão. É aguentar sem treino.
          </p>
          </Reveal>
          <Stagger as="ul" className="mt-10 space-y-5">
            {SIGNS.map((s) => (
              <StaggerItem as="li" key={s} className="flex gap-4 text-lg leading-relaxed">
                <span className="mt-2.5 h-2 w-2 shrink-0 rounded-full bg-[#A67C52]" />
                {s}
              </StaggerItem>
            ))}
          </Stagger>
          <Reveal as="p" className="mt-12 border-l-4 border-[#A67C52] pl-5 font-display text-xl leading-snug sm:text-2xl">
            Resolver tudo no peito não é força. Seu filho não aprende com o que você fala. Ele grava como você reage sob
            pressão.
          </Reveal>
        </div>
      </section>

      {/* 3. A virada */}
      <section className="relative overflow-hidden">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-6 py-24 md:grid-cols-12">
          <Reveal y={40} className="relative mx-auto aspect-[4/5] w-full max-w-[420px] overflow-hidden rounded-2xl border border-white/10 shadow-[0_40px_100px_-40px_rgba(201,168,76,0.45)] md:col-span-5">
            <Image
              src="/assets/images/pilares/biblioteca.jpg"
              alt="Dr. Matheus Morari lendo um livro em sua biblioteca"
              fill
              sizes="(max-width: 768px) 100vw, 420px"
              className="object-cover transition duration-[1.6s] ease-out hover:scale-[1.04]"
            />
          </Reveal>
          <Reveal delay={0.12} className="md:col-span-7">
            <Eyebrow>A virada</Eyebrow>
            <h2 className="mt-4 font-display text-4xl font-bold leading-[1.08] sm:text-5xl">Ninguém chega ao pódio sozinho.</h2>
            <div className="mt-6 space-y-5 text-lg leading-relaxed text-white/70">
              <p>
                Nenhum atleta de elite vive só de competição. Ele treina, se forma e se cuida, senão a medalha não vem.
                Nenhum soldado vai para a guerra sem treino: sem formação, sem comando e sem tropa, ele é o alvo mais fácil.
              </p>
              <p>A Comunidade Pilares é o seu treino. Não para a medalha ser sua, mas para ela chegar na sua casa.</p>
            </div>
            <p className="mt-8 font-display text-2xl italic text-[var(--accent)]">“Ferro se afia com ferro.”</p>
          </Reveal>
        </div>
      </section>

      {/* 4. O que você recebe */}
      <section className="bg-[#F3EEE6] text-[#1A1A1A]">
        <div className="mx-auto max-w-5xl px-6 py-24">
          <Reveal>
          <Eyebrow dark>Por dentro da comunidade</Eyebrow>
          <h2 className="mt-4 font-display text-3xl font-bold leading-tight sm:text-[2.6rem]">Tudo o que você recebe como membro</h2>
          </Reveal>
          <Stagger className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2">
            {STACK.map((item, i) => {
              const Icon = STACK_ICONS[i];
              return (
                <StaggerItem key={item.title} className="flex gap-5 rounded-2xl border border-black/10 bg-white/60 p-6 transition duration-300 hover:-translate-y-1 hover:border-[#A67C52]/50 hover:bg-white hover:shadow-[0_20px_50px_-25px_rgba(0,0,0,0.35)]">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#1A1A1A] text-[var(--accent)]">
                    <Icon size={22} strokeWidth={1.6} />
                  </span>
                  <div>
                    <h3 className="font-display text-xl font-bold">{item.title}</h3>
                    <p className="mt-1.5 leading-relaxed text-black/65">{item.text}</p>
                  </div>
                </StaggerItem>
              );
            })}
          </Stagger>
        </div>
      </section>

      {/* 5. Como funciona */}
      <section>
        <div className="mx-auto max-w-6xl px-6 py-24">
          <Reveal className="text-center">
            <h2 className="font-display text-3xl font-bold sm:text-4xl">Do sim ao primeiro encontro</h2>
            <p className="mx-auto mt-3 max-w-xl text-white/60">Quatro passos. Você só precisa dar o primeiro.</p>
          </Reveal>
          <Stagger as="ol" className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <StaggerItem as="li" key={step.title} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 transition duration-300 hover:-translate-y-1 hover:border-[var(--accent)]/40">
                <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--accent)]/50 font-display text-lg text-[var(--accent)]">
                  {i + 1}
                </span>
                <h3 className="mt-5 text-lg font-semibold">{step.title}</h3>
                <p className="mt-2 leading-relaxed text-white/60">{step.text}</p>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      </section>

      {/* 6. Quem conduz */}
      <section className="border-y border-white/5 bg-[#111113]">
        <Reveal className="mx-auto grid max-w-5xl grid-cols-1 items-center gap-10 px-6 py-20 md:grid-cols-12">
          <div className="relative mx-auto aspect-[4/5] w-full max-w-[300px] overflow-hidden rounded-2xl md:col-span-5">
            <Image src="/assets/images/pilares/mesa.jpg" alt="Dr. Matheus Morari sentado à mesa, de terno marrom" fill sizes="300px" className="object-cover object-top" />
          </div>
          <div className="md:col-span-7">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">Quem conduz</p>
            <h2 className="mt-3 font-display text-3xl font-bold">Dr. Matheus Morari</h2>
            <p className="mt-1 text-sm text-white/50">Psicólogo clínico · {CRP}</p>
            <p className="mt-5 leading-relaxed text-white/75">
              Psicólogo com formação em psicologia sistêmica e hipnoterapia. Atende homens que lideram e carregam pressão
              em silêncio. O trabalho é técnico, direto e sem autoajuda.
            </p>
          </div>
        </Reveal>
      </section>

      {/* 6b. Depoimentos (atendimento individual) */}
      <TestimonialsSection
        limit={3}
        title="Quem já passou pelo trabalho do Dr. Matheus"
        highlightWord="Dr. Matheus"
        subtitle="Relatos de homens atendidos individualmente pelo Dr. Matheus. A Comunidade Pilares começa em janeiro de 2027: estes depoimentos mostram quem vai conduzir os encontros."
      />

      {/* 7. Planos */}
      <section id="planos" className="relative scroll-mt-6 overflow-hidden">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[500px] bg-[radial-gradient(ellipse_at_top,var(--accent)_0%,transparent_65%)] opacity-[0.10]" />
        <div className="relative mx-auto max-w-6xl px-6 py-24">
          <Reveal className="text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">Membro fundador</p>
            <h2 className="mt-4 font-display text-3xl font-bold sm:text-5xl">Escolha o seu plano</h2>
            <p className="mx-auto mt-4 max-w-xl text-white/60">
              Todos os planos dão acesso a tudo. Muda só o tempo de compromisso.
            </p>
            <div className="mx-auto mt-8 flex max-w-2xl items-start gap-4 rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent)]/[0.07] p-5 text-left sm:items-center">
              <Hourglass size={26} className="mt-0.5 shrink-0 text-[var(--accent)] sm:mt-0" strokeWidth={1.6} />
              <p className="text-[15px] leading-relaxed text-white/85">
                <strong className="font-semibold text-[#F5F0EB]">Estes valores não vão se repetir.</strong> São uma condição
                exclusiva de membro fundador, para quem entra antes do primeiro encontro. Depois que a comunidade começar, a
                entrada será por outro valor.
              </p>
            </div>
          </Reveal>
          <Stagger className="mx-auto mt-14 grid max-w-5xl grid-cols-1 items-center gap-6 lg:grid-cols-3">
            {PLANS.map((plan) => (
              <StaggerItem
                key={plan.id}
                className={`relative flex flex-col rounded-2xl border p-8 transition duration-300 hover:-translate-y-1 ${
                  plan.featured
                    ? 'border-[var(--accent)]/70 bg-gradient-to-b from-[#1d1912] to-[#121212] shadow-[0_30px_90px_-30px_rgba(201,168,76,0.6)] lg:order-2 lg:py-11'
                    : 'border-white/10 bg-[#121214]'
                } ${plan.id === 'mensal' ? 'lg:order-3' : ''} ${plan.id === 'trimestral' ? 'lg:order-1' : ''}`}
              >
                {plan.featured && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--accent)] px-4 py-1 text-xs font-semibold text-[#111]">
                    Melhor valor
                  </span>
                )}
                <p className="text-center text-xs font-semibold uppercase tracking-[0.22em] text-white/45">{plan.period}</p>
                <h3 className="mt-2 text-center font-display text-3xl font-bold">{plan.name}</h3>
                <p className="mt-5 flex items-baseline justify-center gap-1 whitespace-nowrap">
                  <span className="text-lg text-white/60">R$</span>
                  <span className="font-display text-6xl font-bold">{plan.monthly}</span>
                  <span className="text-white/60">/mês</span>
                </p>
                <p className="mt-2 whitespace-nowrap text-center text-sm text-white/45">{plan.detail}</p>
                <ul className="mt-7 flex-1 space-y-2.5 border-t border-white/10 pt-6 text-sm text-white/75">
                  {['Encontros semanais ao vivo', 'Mapeamento de entrada', 'Manual do Pilar', 'Grupo fechado de membros'].map((f) => (
                    <li key={f} className="flex gap-2.5">
                      <Check size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                      {f}
                    </li>
                  ))}
                </ul>
                <p className="mt-5 text-center text-sm text-white/55">{plan.note}</p>
                <BuyButton
                  href={planHref(plan)}
                  label={`Quero o ${plan.name}`}
                  slug={`${SLUG}-${plan.id}`}
                  position={`plano-${plan.id}`}
                  darkText={plan.featured}
                  className={`mt-6 w-full whitespace-nowrap ${plan.featured ? '' : 'bg-transparent! border border-white/25 shadow-none!'}`}
                />
              </StaggerItem>
            ))}
          </Stagger>
          <p className="mt-8 flex items-center justify-center gap-2 text-xs text-white/40">
            <Lock size={12} /> Pagamento seguro
          </p>
        </div>
      </section>

      {/* 8. Para quem é */}
      <section className="border-t border-white/5">
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-12 px-6 py-20 md:grid-cols-2">
          <div>
            <h2 className="font-display text-2xl font-bold">É para você se…</h2>
            <ul className="mt-6 space-y-4">
              {FOR_WHOM.map((item) => (
                <li key={item} className="flex gap-3 leading-relaxed text-white/80">
                  <Check size={20} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold">Não é para…</h2>
            <ul className="mt-6 space-y-4">
              {NOT_FOR.map((item) => (
                <li key={item} className="flex gap-3 leading-relaxed text-white/60">
                  <X size={20} className="mt-0.5 shrink-0 text-white/35" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 9. Garantia + dúvidas */}
      <section className="bg-[#F3EEE6] text-[#1A1A1A]">
        <div className="mx-auto max-w-3xl px-6 py-20">
          <div className="flex flex-col items-start gap-5 rounded-2xl border border-black/10 bg-white/60 p-7 sm:flex-row">
            <ShieldCheck size={40} className="shrink-0 text-[#A67C52]" />
            <div>
              <h2 className="font-display text-2xl font-bold">Garantia de 7 dias</h2>
              <p className="mt-2 leading-relaxed text-black/70">
                Assinou e mudou de ideia? Peça o reembolso em até 7 dias pela própria plataforma de pagamento. Sem
                burocracia e sem precisar explicar.
              </p>
            </div>
          </div>

          <h2 className="mt-16 font-display text-3xl font-bold">Dúvidas frequentes</h2>
          <div className="mt-6 divide-y divide-black/10 border-y border-black/10">
            {FAQ.map((item) => (
              <details key={item.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                  {item.q}
                  <span className="text-xl text-[#A67C52] transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 leading-relaxed text-black/70">{item.a}</p>
              </details>
            ))}
          </div>
          <a
            href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent('Olá, Dr. Matheus! Tenho uma dúvida sobre a Comunidade Pilares.')}`}
            target="_blank"
            rel="noopener noreferrer"
            data-gtm="lp-whatsapp"
            className="mt-8 inline-block font-semibold underline decoration-[#A67C52] underline-offset-4"
          >
            Tirar dúvida no WhatsApp
          </a>
        </div>
      </section>

      {/* 10. Chamada final */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[420px] bg-[radial-gradient(ellipse_at_bottom,var(--accent)_0%,transparent_65%)] opacity-[0.16]" />
        <Reveal className="relative mx-auto max-w-3xl px-6 py-24 text-center">
          <h2 className="font-display text-3xl font-bold leading-tight sm:text-5xl">
            Sua família precisa de um pilar inteiro, não de um pilar aguentando.
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-white/65">A condição de membro fundador acaba quando os encontros começarem, e esse preço não volta.</p>
          <div className="mt-10 flex justify-center">
            <BuyButton href="#planos" label="Quero ser membro fundador" slug={SLUG} position="final" darkText />
          </div>
        </Reveal>
      </section>

      <footer className="border-t border-white/5 py-8 text-center text-xs text-white/40">
        Comunidade Pilares · Dr. Matheus Morari · Psicólogo · {CRP}
        <br />
        Em crise ou risco imediato: CVV 188 (24h) · SAMU 192.
      </footer>
      </MotionRoot>
    </main>
  );
}
