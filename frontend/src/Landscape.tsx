// Original layered illustration. The sky extends left behind the headline.
export function Landscape() {
  function pine(x: number, y: number, h: number, color: string) {
    return (
      <g
        key={x}
        transform={`translate(${x} ${y}) scale(${h / 100})`}
        fill={color}
      >
        <path d="M-2 0H2L1-72H-1Z M0-100L-12-68L-7-70L-18-47L-11-49L-23-25L-15-27L-27-9Q0-16 27-9L15-27L23-25L11-49L18-47L7-70L12-68Z" />
      </g>
    )
  }
  return (
    <svg className="landscape" viewBox="0 0 1000 400" aria-hidden="true">
      <defs>
        <linearGradient id="mist">
          <stop stopColor="#fff5dc" />
          <stop offset="1" stopColor="#fff5dc" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sun" x2="0" y2="1">
          <stop stopColor="#ffaf52" />
          <stop offset="1" stopColor="#ffd478" />
        </linearGradient>
      </defs>
      <circle cx="668" cy="132" r="99" fill="#ffde97" opacity=".36" />
      <circle cx="668" cy="132" r="78" fill="url(#sun)" />
      <g fill="#fffdf1" opacity=".87">
        <path d="M318 116q17-15 48-11q28-41 72-7q28-10 56 14l48 5Z" />
        <path d="M700 88l58-8q18-21 41-13q34-39 78-1q29-6 50 17Z" />
      </g>
      <path
        fill="#b3cdb0"
        d="M0 260L239 193L354 212L485 155L526 165L599 124L690 197L796 131L851 146L1000 74V400H0Z"
      />
      <path
        fill="#78ad91"
        d="M0 324Q365 166 505 203Q544 200 614 162Q660 160 734 209L873 128L902 137L1000 80V400H0Z"
      />
      <path
        fill="#43897b"
        d="M165 377Q304 255 432 248T658 207Q735 172 767 184L1000 96V400Z"
      />
      <path fill="#1b6762" d="M215 400Q290 260 495 255T817 209L1000 160V400Z" />
      {Array.from({ length: 75 }, (_, i) =>
        pine(
          378 + i * 9,
          273 - 0.00024 * (i * 9) ** 2,
          18 + 26 * Math.abs(Math.sin(i * 4.1)),
          '#1b6762',
        ),
      )}
      <path fill="#97b95a" d="M190 400Q460 290 690 248Q820 227 1000 209V400Z" />
      <path fill="#659d55" d="M300 400Q662 215 1000 238V400Z" />
      <path
        d="M545 400Q855 336 679 301Q585 280 776 249Q652 284 727 291Q923 310 767 400Z"
        fill="#ffe4a3"
      />
      <path
        fill="#155953"
        d="M160 401Q302 300 480 336Q660 367 877 317L1000 286V401Z"
      />
      <path fill="#0c4645" d="M479 400Q800 354 1000 240V400Z" />
      {[385, 425, 454, 482, 506, 532, 833, 872, 915, 942, 981].map((x, i) =>
        pine(
          x,
          i < 6 ? 360 : 340,
          [74, 110, 77, 150, 88, 58, 106, 158, 117, 228, 298][i],
          i < 6 ? '#155953' : '#104e49',
        ),
      )}
      <g transform="translate(652 246) rotate(6)">
        <ellipse cx="46" cy="65" rx="57" ry="5" fill="#4e522b" opacity=".4" />
        <rect x="22" y="-6" width="47" height="10" rx="3" fill="#995434" />
        <rect x="53" y="-10" width="21" height="14" rx="4" fill="#32585a" />
        <path fill="#fff6df" d="M0 31L10 9Q12 3 20 3H85Q96 3 96 15V53H0Z" />
        <path fill="#f9952d" d="M0 31H96V57Q61 61 0 58Z" />
        <path
          fill="#204b50"
          d="M5 29L14 10H29V29ZM34 10H50V29H34ZM55 10H71V29H55ZM76 10H91V29H76Z"
        />
        <path stroke="#fff8d4" strokeWidth="4" d="M0 39H96" />
        <rect x="-3" y="49" width="10" height="6" rx="2" fill="#263f44" />
        <circle cx="4" cy="43" r="4" fill="#fff7bd" />
        {[19, 77].map((x) => (
          <circle
            key={x}
            cx={x}
            cy="57"
            r="8"
            fill="#f6dea5"
            stroke="#243b3d"
            strokeWidth="6"
          />
        ))}
      </g>
      <path
        d="M500 67q11-3 18 7q4-12 17-13M452 55q8-2 13 5q4-9 13-10M550 92q7-2 12 5q3-9 12-10"
        fill="none"
        stroke="#245451"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path fill="url(#mist)" d="M0 0H520V400H0Z" />
    </svg>
  )
}
