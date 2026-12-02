import type { Metadata } from 'next';
import Image from 'next/image';
import { Check, X, ShieldCheck, Lock } from 'lucide-react';
import { CRP, WHATSAPP_NUMBER } from '@/lib/constants';
import { BuyButton } from '@/components/sales/BuyButton';
import { PillarCrack } from './PillarCrack';

// Comunidade Pilares: grupo semanal de formação e partilha para homens.
// Preencha checkoutUrl de cada plano com o link da plataforma de pagamento.
// Enquanto estiver vazio, o botão abre o WhatsApp com o plano escolhido.
const SLUG = 'comunidade-pilares';

const PLANS = [
  {
    id: 'anual',
    name: 'Anual',
    monthly: '57',
    detail: '12x de R$ 57 · R$ 684 no ano',
    note: 'O menor valor por mês. Um ano inteiro de treino.',
    featured: true,
    checkoutUrl: '',
  },
  {
    id: 'trimestral',
    name: 'Trimestral',
    monthly: '77',
    detail: '3x de R$ 77 · R$ 231 a cada 3 meses',
    note: 'Tempo para criar o hábito e sentir a diferença.',
    featured: false,
    checkoutUrl: '',
  },
  {
    id: 'mensal',
    name: 'Mensal',
    monthly: '97',
    detail: 'R$ 97 por mês',
    note: 'Para quem quer começar mês a mês.',
    featured: false,
    checkoutUrl: '',
  },
];

function planHref(plan: (typeof PLANS)[number]) {
  if (plan.checkoutUrl) return plan.checkoutUrl;
  const msg = `Olá, Dr. Matheus! Quero entrar na Comunidade Pilares como membro fundador, no plano ${plan.name}.`;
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

export default function ComunidadePilaresPage() {
  return (
    <main style={{ '--accent': GOLD } as React.CSSProperties} className="min-h-screen bg-[#0A0A0A] text-[#F5F0EB]">
      <header className="absolute inset-x-0 top-0 z-20">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <div className="relative h-9 w-40">
            <Image
              src="/assets/branding/logo-horizontal-nobg-cropped.png"
              alt="Dr. Matheus Morari"
              fill
              className="object-contain object-left"
              priority
            />
          </div>
          <a href="#planos" className="hidden text-sm text-white/70 underline-offset-4 hover:text-white hover:underline sm:block">
            Ver planos
          </a>
        </div>
      </header>

      {/* 1. Hero */}
      <section className="relative isolate flex min-h-[100svh] items-end overflow-hidden">
        <div className="absolute inset-0 -z-10 md:left-auto md:w-[58%]">
          <Image
            src="/assets/images/f6.jpeg"
            alt="Dr. Matheus Morari sentado em poltrona, em estúdio escuro"
            fill
            priority
            sizes="(max-width: 768px) 100vw, 58vw"
            className="object-cover object-[center_20%]"
          />
        </div>
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/70 to-[#0A0A0A]/10 md:bg-[linear-gradient(to_right,#0A0A0A_42%,rgba(10,10,10,0.6)_62%,rgba(10,10,10,0.1)_100%)]" />
        <div className="mx-auto w-full max-w-6xl px-6 pb-16 pt-32 md:pb-24">
          <div className="max-w-xl">
            <p className="font-display text-lg italic text-[var(--accent)]">Comunidade Pilares</p>
            <h1 className="mt-4 font-display text-[2.6rem] font-black leading-[1.02] sm:text-6xl md:text-7xl">
              Você sustenta a casa. Quem sustenta você?
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-white/75">
              Um encontro por semana, ao vivo, entre homens que carregam família, empresa e pressão. Formação e partilha
              conduzidas pelo psicólogo Matheus Morari, para você parar de carregar tudo sozinho.
            </p>
            <div className="mt-9 flex flex-col items-start gap-3">
              <BuyButton href="#planos" label="Quero ser membro fundador" slug={SLUG} position="hero" darkText />
              <p className="text-sm text-white/55">Inscrições de fundador abertas. Primeiro encontro em janeiro de 2027.</p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Pressão: o pilar trincando */}
      <section className="border-t border-white/5 bg-[#111113]">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-6 py-20 md:grid-cols-12 md:py-28">
          <div className="md:col-span-7">
            <h2 className="font-display text-4xl font-bold leading-[1.05] sm:text-5xl">Todo pilar vive sob pressão.</h2>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/70">
              O pilar segura a estrutura inteira. Se ele cai, o templo cai junto. Com o homem é igual: não existe homem
              sem cobrança, sem peso e sem gente dependendo dele. O problema não é a pressão. É aguentar sem treino, até
              trincar por dentro enquanto por fora tudo parece pintadinho.
            </p>
            <ul className="mt-10 space-y-5">
              {SIGNS.map((s) => (
                <li key={s} className="flex gap-4 text-lg leading-relaxed text-white/85">
                  <span className="mt-3 h-px w-6 shrink-0 bg-[var(--accent)]" />
                  {s}
                </li>
              ))}
            </ul>
          </div>
          <div className="md:col-span-5">
            <PillarCrack />
          </div>
        </div>
      </section>

      {/* 3. Custo de continuar sozinho */}
      <section className="bg-[#F3EEE6] text-[#1A1A1A]">
        <div className="mx-auto max-w-3xl px-6 py-20 md:py-24">
          <h2 className="font-display text-3xl font-bold leading-tight sm:text-4xl">
            Resolver tudo no peito não é força. É risco.
          </h2>
          <div className="mt-8 space-y-5 text-lg leading-relaxed text-black/75">
            <p>
              O lobo solitário que aguenta calado e só aumenta a carga de trabalho não está protegendo ninguém. Está
              colocando a si mesmo, a esposa e os filhos em risco.
            </p>
            <p>
              Seu filho não aprende com o que você fala. Ele grava como você reage sob pressão. Quando o pilar trinca, a
              conta não chega só para você.
            </p>
            <p className="font-display text-2xl leading-snug text-black">
              Não é que você não saiba ser homem. É que ninguém te deu treino, comando e irmãos ao lado.
            </p>
          </div>
        </div>
      </section>

      {/* 4. A virada: treino */}
      <section>
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-6 py-20 md:grid-cols-2 md:py-28">
          <div className="relative mx-auto aspect-[4/5] w-full max-w-md overflow-hidden rounded-sm">
            <Image
              src="/assets/images/f2.jpeg"
              alt="Dr. Matheus Morari de perfil, pensativo, em poltrona de couro"
              fill
              sizes="(max-width: 768px) 100vw, 448px"
              className="object-cover"
            />
          </div>
          <div>
            <h2 className="font-display text-4xl font-bold leading-[1.05] sm:text-5xl">Ninguém chega ao pódio sozinho.</h2>
            <div className="mt-6 space-y-5 text-lg leading-relaxed text-white/70">
              <p>
                Nenhum atleta de elite vive só de competição. Ele treina, se forma e se cuida, senão a medalha não vem.
                Nenhum soldado de elite vai para a guerra sem treino. O soldado sem formação, sem comando e sem tropa é o
                alvo mais fácil.
              </p>
              <p>
                A Comunidade Pilares é o seu treino. Não para a medalha ser sua, mas para ela chegar na sua casa.
              </p>
              <p className="font-display text-2xl text-[#F5F0EB]">Ferro se afia com ferro. Homem se fortalece com homem.</p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. O que você recebe */}
      <section className="border-y border-white/5 bg-[#111113]">
        <div className="mx-auto max-w-6xl px-6 py-20 md:py-28">
          <h2 className="max-w-2xl font-display text-4xl font-bold leading-[1.05] sm:text-5xl">
            Tudo o que você recebe como membro
          </h2>
          <div className="mt-12 grid grid-cols-1 gap-x-14 md:grid-cols-2">
            {STACK.map((item) => (
              <div key={item.title} className="flex gap-4 border-t border-white/10 py-7">
                <Check size={22} className="mt-1 shrink-0 text-[var(--accent)]" />
                <div>
                  <h3 className="font-display text-2xl font-bold">{item.title}</h3>
                  <p className="mt-2 leading-relaxed text-white/65">{item.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Como funciona */}
      <section>
        <div className="mx-auto max-w-6xl px-6 py-20 md:py-24">
          <h2 className="font-display text-3xl font-bold sm:text-4xl">Como funciona, do sim ao primeiro encontro</h2>
          <ol className="mt-12 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="border-l border-[var(--accent)]/50 pl-5">
                <span className="font-display text-4xl text-[var(--accent)]">{i + 1}</span>
                <h3 className="mt-3 text-lg font-semibold">{step.title}</h3>
                <p className="mt-2 leading-relaxed text-white/60">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 7. Quem conduz */}
      <section className="border-y border-white/5 bg-[#1A2332]">
        <div className="mx-auto grid max-w-5xl grid-cols-1 items-center gap-10 px-6 py-20 md:grid-cols-12">
          <div className="relative mx-auto aspect-[4/5] w-full max-w-[320px] overflow-hidden rounded-sm md:col-span-5">
            <Image
              src="/assets/images/Foto 3.jpeg"
              alt="Dr. Matheus Morari em retrato profissional"
              fill
              sizes="320px"
              className="object-cover object-top"
            />
          </div>
          <div className="md:col-span-7">
            <p className="font-display text-lg italic text-[var(--accent)]">Quem conduz</p>
            <h2 className="mt-2 font-display text-4xl font-bold">Dr. Matheus Morari</h2>
            <p className="mt-1 text-sm text-white/55">Psicólogo clínico · {CRP}</p>
            <p className="mt-5 leading-relaxed text-white/80">
              Psicólogo com formação em psicologia sistêmica e hipnoterapia. Atende homens que lideram e carregam pressão
              em silêncio. O trabalho é técnico, direto e sem autoajuda: menos discurso de palco, mais estrutura.
            </p>
          </div>
        </div>
      </section>

      {/* 8. Planos */}
      <section id="planos" className="scroll-mt-6">
        <div className="mx-auto max-w-6xl px-6 py-20 md:py-28">
          <div className="max-w-2xl">
            <h2 className="font-display text-4xl font-bold leading-[1.05] sm:text-5xl">Escolha o seu plano de fundador</h2>
            <p className="mt-5 text-lg leading-relaxed text-white/65">
              Todos os planos dão acesso a tudo: encontros semanais, mapeamento, manual e grupo de membros. Muda só o
              tempo de compromisso.
            </p>
          </div>
          <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {PLANS.map((plan) => (
              <div
                key={plan.id}
                className={`flex flex-col rounded-sm border p-8 ${
                  plan.featured
                    ? 'border-[var(--accent)] bg-[#16140F] lg:-my-4 lg:py-12'
                    : 'border-white/10 bg-[#111113]'
                }`}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-display text-2xl font-bold">{plan.name}</h3>
                  {plan.featured && <span className="text-sm text-[var(--accent)]">Melhor valor</span>}
                </div>
                <p className="mt-6 flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-lg text-white/60">R$</span>
                  <span className="font-display text-6xl font-black">{plan.monthly}</span>
                  <span className="text-white/60">/mês</span>
                </p>
                <p className="mt-2 whitespace-nowrap text-sm text-white/50">{plan.detail}</p>
                <p className="mt-6 flex-1 leading-relaxed text-white/70">{plan.note}</p>
                <BuyButton
                  href={planHref(plan)}
                  label={`Assinar ${plan.name.toLowerCase()}`}
                  slug={`${SLUG}-${plan.id}`}
                  position={`plano-${plan.id}`}
                  darkText={plan.featured}
                  className={`mt-8 w-full ${plan.featured ? '' : 'bg-transparent! border border-white/25 shadow-none!'}`}
                />
              </div>
            ))}
          </div>
          <div className="mt-12 flex flex-col gap-5 rounded-sm border border-white/10 p-7 sm:flex-row sm:items-center">
            <ShieldCheck size={40} className="shrink-0 text-[var(--accent)]" />
            <div>
              <h3 className="font-display text-2xl font-bold">Garantia de 7 dias</h3>
              <p className="mt-1 leading-relaxed text-white/65">
                Assinou e mudou de ideia? Peça o reembolso em até 7 dias pela própria plataforma de pagamento, sem precisar
                explicar.
              </p>
            </div>
            <p className="flex items-center gap-2 text-sm text-white/45 sm:ml-auto">
              <Lock size={14} /> Pagamento seguro
            </p>
          </div>
        </div>
      </section>

      {/* 9. Para quem é */}
      <section className="border-t border-white/5 bg-[#111113]">
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-12 px-6 py-20 md:grid-cols-2">
          <div>
            <h2 className="font-display text-3xl font-bold">É para você se…</h2>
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
            <h2 className="font-display text-3xl font-bold">Não é para…</h2>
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

      {/* 10. Dúvidas */}
      <section className="bg-[#F3EEE6] text-[#1A1A1A]">
        <div className="mx-auto max-w-3xl px-6 py-20">
          <h2 className="font-display text-3xl font-bold sm:text-4xl">Dúvidas frequentes</h2>
          <div className="mt-8 divide-y divide-black/10 border-y border-black/10">
            {FAQ.map((item) => (
              <details key={item.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold">
                  {item.q}
                  <span className="text-2xl text-[#A67C52] transition group-open:rotate-45">+</span>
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
            className="mt-8 inline-block font-semibold text-[#1A1A1A] underline decoration-[#A67C52] underline-offset-4"
          >
            Tirar dúvida no WhatsApp
          </a>
        </div>
      </section>

      {/* 11. Chamada final */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[420px] bg-[radial-gradient(ellipse_at_bottom,var(--accent)_0%,transparent_65%)] opacity-[0.14]" />
        <div className="relative mx-auto max-w-3xl px-6 py-24 text-center md:py-32">
          <h2 className="font-display text-4xl font-bold leading-[1.05] sm:text-5xl">
            Sua família precisa de um pilar inteiro, não de um pilar aguentando.
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-white/65">
            Entre agora como membro fundador e esteja no primeiro encontro em janeiro.
          </p>
          <div className="mt-10 flex justify-center">
            <BuyButton href="#planos" label="Quero ser membro fundador" slug={SLUG} position="final" darkText />
          </div>
        </div>
      </section>

      <footer className="border-t border-white/5 py-8 text-center text-xs leading-relaxed text-white/40">
        Comunidade Pilares · Dr. Matheus Morari · Psicólogo · {CRP}
        <br />
        Em crise ou risco imediato: CVV 188 (24h) · SAMU 192.
      </footer>
    </main>
  );
}
