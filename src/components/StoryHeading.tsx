import { useId } from 'react'
import { MUTATION_STORIES } from '../game/constants'
import { FAIRS, type FairId } from '../game/storyLetters'
import type { StoryArt } from '../game/types'

export type StoryScene = { art: StoryArt } | { fair: FairId } | 'ending' | 'commission'

// 五种杂交草各对应一位寄信人。直接沿用花会配方，选花、回执和图鉴看到同一幅画。
function motifs(scene: StoryScene): StoryArt[] {
  if (scene === 'commission') return []
  if (scene === 'ending') return ['night', 'moon', 'crane', 'seasons', 'river']
  if ('art' in scene) return [scene.art]
  return MUTATION_STORIES.filter(s => FAIRS[scene.fair].herbs.some(h => h === s.herbs[0])).map(s => s.art)
}

function Lantern({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M0 -90V48" stroke="var(--color-wood)" strokeWidth="2" />
      <circle r="34" className="fill-glow/15" />
      <circle r="26" className="fill-glow/25" />
      <path d="M-8 -21C-27 -17 -27 17 -8 21H8C27 17 27 -17 8 -21Z" className="fill-error-500" />
      <ellipse rx="18" ry="21" className="fill-error-400" />
      <ellipse rx="14" ry="21" className="fill-warning-400" />
      <ellipse rx="10" ry="21" className="fill-glow" />
      <path d="M0 -20V20M-18 -10Q0 -6 18 -10M-20 1Q0 5 20 1M-17 12Q0 16 17 12" fill="none" className="stroke-wood/60" />
      <path d="M-9 -24H9V-19H-9ZM-9 19H9V24H-9Z" className="fill-gray-900" />
      <circle cy="31" r="3" className="fill-gold" />
      <path d="M0 33Q5 41 4 57L1 53L0 60L-3 54L-5 57Q-3 37 0 33" className="fill-error-500" />
    </g>
  )
}

function Ferry() {
  return (
    <g transform="translate(351 122)">
      <path d="M-55 3H48L18 6L43 7L-20 9L17 11L-4 14L-40 10L-24 8L-48 6Z" className="fill-primary-900/30" />
      <path d="M-21 -8V-21H17V-8M-32 -13V-33L-42 -29M24 -4L64 -27" fill="none" className="stroke-primary-900" strokeWidth="2" />
      <path d="M-54 -14Q-22 -7 35 -11L57 -16L39 -1Q19 1 -37 0Q-48 -5 -54 -14" className="fill-primary-900" />
      <path d="M-48 -10Q-10 -3 46 -10" fill="none" className="stroke-warning-200" strokeWidth="2" />
      <path d="M-26 -8Q-24 -31 -14 -31H13Q24 -30 26 -9Z" className="fill-primary-700" />
      <path d="M-23 -10Q-22 -29 -14 -29Q-8 -29 -7 -10Z" className="fill-wood" />
      <path d="M-22 -11Q-21 -26 -15 -26Q-10 -25 -9 -11Z" className="fill-glow" />
      <path d="M-5 -30Q3 -23 2 -10M6 -30Q15 -23 14 -10M-15 -27V-10" fill="none" className="stroke-primary-900" strokeWidth="1.6" />
      <path d="M-42 -29V-15M-43 4L-35 5L-46 7M-22 6H-8M-12 10H-20" fill="none" className="stroke-glow" strokeWidth="1.6" />
      <circle cx="-42" cy="-21" r="9" className="fill-glow/20" />
      <circle cx="-42" cy="-21" r="4" className="fill-glow" />
    </g>
  )
}

function Crane() {
  return (
    <g transform="translate(324 53) rotate(-9)" strokeLinejoin="round" className="stroke-wood" strokeWidth=".9">
      <path d="M0 10L-23 -39L20 6L61 -15L23 14L-15 18L-34 -10L-54 -8L-30 -15Z" className="fill-gray-50" />
      <path d="M-23 -39L6 3L20 6ZM-16 17L28 2L23 14L-2 21ZM-30 -15L-34 -10L-15 18L-9 15Z" className="fill-warning-200" />
      <path d="M-11 13L49 -32L20 6Z" className="fill-gray-50" />
      <path d="M-11 13L19 6L49 -32Z" className="fill-gray-200" />
      <path d="M-53 -8L-42 6" fill="none" className="stroke-error-500" />
      <path d="M-55 7L-32 2L-29 17L-52 22Z" className="fill-gray-50" />
      <path d="M-55 7L-41 13L-32 2" fill="none" />
      <circle cx="-41" cy="13" r="2.8" className="fill-error-500" />
    </g>
  )
}

function Bamboo() {
  return (
    <g className="fill-primary-800">
      <path d="M485 -8Q443 27 392 31Q432 26 473 -8M477 0Q459 40 434 65Q457 37 468 -4M436 20Q389 3 366 7Q412 5 438 18" />
      <path d="M416 26Q406 42 374 52Q391 35 416 26M405 29Q376 42 350 32Q386 34 405 29M424 26Q427 62 402 81Q412 43 424 26M446 46Q445 72 420 95Q428 66 446 46M451 41Q473 73 453 99Q459 75 451 41M461 29Q483 39 488 72Q462 51 461 29M398 10Q360 0 333 19Q383 13 398 10M407 11Q386 27 357 22Q392 13 407 11" />
      <path d="M470 66Q456 87 462 120Q477 94 470 66M471 61Q445 76 439 106Q464 87 471 61M383 7Q357 25 325 24Q365 17 383 7M481 33Q475 72 449 76Z" opacity=".6" />
    </g>
  )
}

function Stars() {
  return (
    <g className="fill-glow">
      <path d="M157 96Q284 18 414 29Q320 21 232 73Q329 19 480 44V24Q305 0 157 96" opacity=".17" />
      <path d="M399 36L404 51L418 55L404 58L399 74L395 58L381 55L395 51ZM278 24L281 33L290 35L281 37L278 46L276 37L267 35L276 33ZM360 10L362 15L369 17L362 19L360 26L358 19L351 17L358 15Z" />
      <path d="M170 78Q305 0 473 31M201 78Q326 8 440 29" fill="none" className="stroke-glow/60" strokeDasharray="1 9" strokeWidth="2" strokeLinecap="round" />
      <circle cx="416" cy="18" r="2" /><circle cx="355" cy="48" r="2" /><circle cx="304" cy="42" r="1.5" />
      <circle cx="376" cy="62" r="1.5" /><circle cx="248" cy="39" r="2" /><circle cx="466" cy="37" r="3" />
    </g>
  )
}

function Pines() {
  return (
    <g className="fill-primary-900">
      <path d="M159 100Q191 82 184 58Q191 68 185 81Q201 77 206 66Q201 82 182 85L175 99ZM214 100Q222 82 216 76L222 85L229 80L223 89L224 100Z" />
      <path d="M151 67L166 61L165 58L178 56L182 51L192 55L195 53L218 64L203 63L207 66L170 64ZM190 72L202 66L209 67L215 64L231 72L220 71L210 74ZM144 80L153 75L163 76L173 70L189 77L172 81Z" />
      <path d="M232 49Q241 47 248 54Q251 44 263 43Q249 51 249 59Q242 52 232 49M264 68Q271 66 274 71Q278 66 284 67L274 74Z" />
    </g>
  )
}

function Bridge() {
  return (
    <g className="stroke-primary-800">
      <path d="M120 105Q159 85 177 84Q215 39 257 86L310 105H254C242 55 192 55 180 105Z" strokeWidth="2" className="fill-primary-700" />
      <path d="M164 83Q214 24 272 86M180 83V66M197 70V54M216 63V48M235 69V53M254 82V65" strokeWidth="2" />
      <path d="M175 108Q215 166 258 108H245Q216 153 188 108Z" opacity=".3" className="fill-info-600" />
    </g>
  )
}

// 画幅向左延伸，窄屏保留右侧的主景，宽屏多显示几层远山。每幅画独立引用渐变。
function Landscape({ scene }: { scene: StoryScene }) {
  const id = useId()
  const symbols = motifs(scene)
  const dusk = symbols.includes('night')
  const moon = symbols.includes('moon')
  const stars = symbols.includes('river')
  const bamboo = symbols.includes('seasons') || scene === 'commission'
  const crane = symbols.includes('crane')
  const finale = scene === 'ending'
  const sky = finale ? 'var(--color-error-400)' : stars ? 'var(--color-primary-900)'
    : bamboo ? 'var(--color-primary-400)' : crane ? 'var(--color-wood)' : 'var(--color-info-600)'
  const horizon = moon && !dusk ? 'var(--color-info-100)' : 'var(--color-gold-pale)'
  return (
    <svg viewBox="-800 0 1280 160" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false"
      className="absolute inset-0 size-full pointer-events-none" fill="none">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={sky} />
          <stop offset=".6" stopColor={horizon} />
          <stop offset=".95" stopColor="var(--color-primary-300)" />
        </linearGradient>
        <linearGradient id={id + 'mist'} x2="0" y2="1">
          <stop stopColor="var(--color-info-500)" />
          <stop offset="1" stopColor="var(--color-info-50)" />
        </linearGradient>
      </defs>
      <path d="M-800 0H480V160H-800Z" fill={`url(#${id})`} />
      <g transform={crane ? 'translate(395 55)' : 'translate(325 48)'}>
        <circle r="43" className="fill-glow/15" />
        <circle r="33" className="fill-glow/25" />
        <circle r="26" className={moon ? 'fill-gray-50' : 'fill-glow'} />
      </g>
      {stars && <Stars />}
      <path d="M-650 64Q-380 10 -251 50T-102 34L-38 59L-15 56L51 77L119 45L135 43L148 30L187 59L214 46L264 79L295 62L317 68L340 54L354 60L376 40L431 86L480 40V108H-650Z"
        fill={`url(#${id}mist)`} opacity=".52" />
      <path d="M-800 107L-532 83L-412 33L-360 59L-310 74L-275 57L-254 62L-200 29L-191 34L-178 29L-149 49L-125 16L-117 22L-112 19L-74 62L-24 81L34 49L53 53L70 42L88 46L142 84L174 76L205 89L227 82L256 92L279 80L306 92L363 74L384 80L427 57L437 59L461 44L480 50V109H-460Z"
        fill={`url(#${id}mist)`} />
      <path d="M-58 73Q102 65 139 74L237 71L94 79L153 83L-72 79ZM204 58L318 52L370 55L312 57L339 60ZM327 86L437 74L396 86Z" className="fill-gray-50/50" />
      <path d="M-800 105Q-530 28 -425 66L-366 52L-340 57L-299 38L-284 45L-274 41L-196 91L-148 68L-119 81L-94 70L-68 83L-2 65L12 77L22 74L53 91L117 77L151 95L178 97L180 104H-800ZM325 104L369 94L396 79L410 83L456 65L480 66V105Z" className="fill-info-500/70" />
      {(dusk || scene === 'commission') && <g>
        <path d="M156 98L177 83L193 87L194 69L198 68V57L202 54L204 41L207 54L210 57V68L214 69V92L231 99Z" className="fill-primary-800" />
        <path d="M203 49Q196 59 184 57Q194 65 222 57Q211 60 203 49M203 61Q190 73 180 68Q193 78 226 68Q213 72 203 61M203 72Q186 85 177 78Q188 89 230 79Q213 84 203 72" className="fill-primary-900" />
        <path d="M201 62V65M205 62V65M199 74V77M204 74V77M209 74V77M198 85V90M204 85V90M210 85V90" className="stroke-glow" strokeWidth="2" />
      </g>}
      <path d="M-800 104H480V160H-800Z" className="fill-info-500/30" />
      <path d="M-5 125H151L84 128ZM126 112H272L200 114ZM350 126L464 124L428 127ZM183 146L293 143L251 146ZM270 134H346L282 136ZM256 108H443L335 110ZM395 114H466L437 116Z" className="fill-gray-50/60" />
      <path d="M297 107H357L307 111L342 113L311 118L353 119L295 121L327 126H289L322 129L312 135L335 138H301L329 141L305 149L322 148L301 158L281 154L302 151L287 142L306 135L275 132L316 123L281 120L321 115L287 112L324 110Z" className="fill-glow/70" />
      <path d="M-800 84L-521 99L-481 76L-452 82L-406 78L-327 111L-265 118L-144 123L-83 116L-31 119L-92 126L10 132L128 105L145 107L167 94L180 91L178 109L144 111L126 118L186 119L65 145L-43 160H-800ZM480 63L453 80L435 84L415 97L391 102L480 106Z" className="fill-primary-700" />
      <path d="M480 127Q451 137 423 139L407 145L363 148L352 153L308 160H480ZM462 83L456 98H469ZM444 81L438 98H450ZM468 62L461 89H478ZM184 69L178 96H191ZM172 78L166 97H178Z" className="fill-primary-900" />
      {moon && !dusk ? <Bridge /> : <>
        <path d="M153 101L193 89L224 95L267 109L143 110Z" className="fill-primary-700" />
        {dusk || scene === 'commission' ? <path d="M238 51Q250 44 259 53Q264 42 276 44Q265 48 260 57Q250 49 238 51ZM275 70Q284 64 290 72Q295 67 304 69L290 76Z" className="fill-primary-800" /> : <Pines />}
      </>}
      {moon && <Ferry />}
      {bamboo && <Bamboo />}
      {crane && <Crane />}
      {dusk && <>
        <Lantern x={447} y={49} scale={1.12} />
        <Lantern x={394} y={25} scale={0.7} />
        <path d="M223 117L229 112L236 117L230 119ZM253 135L262 128L270 135L262 138ZM422 120L430 114L437 120L430 123ZM156 129L161 125L166 129L161 130Z" className="fill-glow" />
      </>}
      <path d="M414 160Q400 136 389 131Q405 135 419 160Q415 135 409 125Q421 137 422 159Q427 133 440 127Q429 139 426 160ZM454 158Q456 125 435 103Q454 114 459 146Q457 103 474 97Q463 110 462 139Q467 117 481 119V160Z" className="fill-primary-900" />
    </svg>
  )
}

export default function StoryHeading({ scene, title }: { scene: StoryScene; title: string }) {
  const [first, second] = title.split(' · ')
  const Heading = scene === 'commission' ? 'h3' : 'h4'
  const sender = scene === 'commission' || (scene !== 'ending' && 'art' in scene)
  const label = sender ? second : second && first
  const name = sender ? first : second ?? first
  return (
    <div className="relative isolate flex min-h-20 items-center overflow-hidden bg-gray-100 sm:min-h-28">
      <Landscape scene={scene} />
      <div aria-hidden className="absolute inset-0 bg-linear-to-r from-gray-100 from-30% via-gray-100/95 via-45% to-transparent to-65% sm:from-20% sm:via-35% sm:to-60%" />
      <Heading aria-label={title} className="relative w-3/5 pl-3 py-2 text-primary-800 sm:pl-5">
        {label && <span className="block text-sm leading-5 text-gold-ink">{label}</span>}
        <span className={`block font-serif font-bold leading-snug sm:text-xl sm:tracking-widest ${name.length > 5 ? 'text-base' : 'text-lg'}`}>{name}</span>
      </Heading>
    </div>
  )
}
