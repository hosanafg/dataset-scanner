import { useState } from 'react';
import { ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-react';

interface CarouselSlide {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  imageSrc?: string;
  imageAlt: string;
}

const SLIDES: CarouselSlide[] = [
  {
    id: 'local',
    category: '01 · LOCAL',
    title: 'Pasta no disco',
    subtitle: '— sem envio para a nuvem',
    imageAlt: 'Prévia de leitura local de pasta de imagens',
  },
  {
    id: 'audit',
    category: '02 · AUDITORIA',
    title: 'Diagnóstico automático',
    subtitle: '— corrompidas, órfãs e duplicadas',
    imageAlt: 'Prévia do diagnóstico automático de imagens',
  },
  {
    id: 'clean',
    category: '03 · SANEAMENTO',
    title: 'Galeria interativa',
    subtitle: '— edite classes ou remova pares',
    imageAlt: 'Prévia da galeria de saneamento',
  },
  {
    id: 'holdout',
    category: '04 · HOLDOUT',
    title: 'Split equilibrado',
    subtitle: '— exporte pronto em pasta ou ZIP',
    imageAlt: 'Prévia da separação Holdout e exportação',
  },
];

/**
 * Carrossel editorial assimétrico inspirado no enquadramento da referência:
 * exibe o quadro principal em formato retrato + o próximo quadro espiando à direita,
 * com botão circular Slide (frame de mira + hover laranja) e sem auto-play.
 */
export function HeroFeatureCarousel() {
  const [activeIndex, setActiveIndex] = useState(0);

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + SLIDES.length) % SLIDES.length);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % SLIDES.length);
  };

  const currentSlide = SLIDES[activeIndex];
  const nextSlide = SLIDES[(activeIndex + 1) % SLIDES.length];

  return (
    <section
      aria-label="Como o Dataset scanner funciona"
      className="relative flex w-full items-center"
    >
      {/* Botão circular "Slide" na borda esquerda do carrossel (referência editorial) */}
      <div className="z-20 mr-5 hidden shrink-0 flex-col items-center gap-3 md:flex lg:-ml-6 lg:mr-8">
        <button
          type="button"
          onClick={handleNext}
          aria-label="Avançar slide"
          className="btn-frame-hover flex h-16 w-16 cursor-pointer items-center justify-center rounded-full border border-on-surface-strong/25 bg-[var(--bg)] font-mono text-[11px] font-medium tracking-wider text-on-surface-strong transition-colors duration-150 hover:border-[#ea6a12] hover:bg-[#ea6a12] hover:text-[#151514] active:scale-95"
        >
          Slide
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Slide anterior"
            className="btn-frame-hover liquid-glass-default flex h-8 w-8 cursor-pointer items-center justify-center rounded-full"
          >
            <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={handleNext}
            aria-label="Próximo slide"
            className="btn-frame-hover liquid-glass-default flex h-8 w-8 cursor-pointer items-center justify-center rounded-full"
          >
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Trilha editorial: quadro principal + próximo quadro espiando na borda direita */}
      <div className="flex w-full items-start gap-6 overflow-hidden md:gap-8">
        {/* Quadro ativo */}
        <article className="w-[74%] shrink-0 space-y-4 sm:w-[66%] md:w-[64%]">
          <div className="relative aspect-[3/4] w-full overflow-hidden bg-surface-alt">
            {currentSlide.imageSrc ? (
              <img
                src={currentSlide.imageSrc}
                alt={currentSlide.imageAlt}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 p-6 text-center text-on-surface-muted">
                <ImageIcon className="h-6 w-6 opacity-60" strokeWidth={1.25} />
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] tabular-nums">
                  {currentSlide.category}
                </span>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-on-surface-muted tabular-nums">
              {currentSlide.category}
            </p>
            <h2 className="font-display text-lg font-semibold leading-tight text-on-surface-strong md:text-xl">
              {currentSlide.title}
            </h2>
            <p className="font-mono text-xs text-on-surface-muted">{currentSlide.subtitle}</p>
          </div>
        </article>

        {/* Próximo quadro espiando à direita (clicável para avançar) */}
        <article
          onClick={handleNext}
          className="w-[54%] shrink-0 cursor-pointer space-y-4 opacity-70 transition-opacity duration-150 hover:opacity-100 sm:w-[50%]"
        >
          <div className="relative aspect-[3/4] w-full overflow-hidden bg-surface-alt">
            {nextSlide.imageSrc ? (
              <img
                src={nextSlide.imageSrc}
                alt={nextSlide.imageAlt}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 p-6 text-center text-on-surface-muted">
                <ImageIcon className="h-5 w-5 opacity-50" strokeWidth={1.25} />
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] tabular-nums">
                  {nextSlide.category}
                </span>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-on-surface-muted tabular-nums">
              {nextSlide.category}
            </p>
            <h3 className="font-display text-lg font-semibold leading-tight text-on-surface-strong md:text-xl">
              {nextSlide.title}
            </h3>
            <p className="font-mono text-xs text-on-surface-muted">{nextSlide.subtitle}</p>
          </div>
        </article>
      </div>

      {/* Controles mobile */}
      <div className="mt-4 flex items-center gap-2 md:hidden">
        <button
          type="button"
          onClick={handlePrev}
          aria-label="Slide anterior"
          className="btn-frame-hover liquid-glass-default flex h-10 w-10 cursor-pointer items-center justify-center rounded-full"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={handleNext}
          aria-label="Próximo slide"
          className="btn-frame-hover liquid-glass-default flex h-10 w-10 cursor-pointer items-center justify-center rounded-full"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>
    </section>
  );
}
