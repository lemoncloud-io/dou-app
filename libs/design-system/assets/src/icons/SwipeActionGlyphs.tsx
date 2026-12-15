import * as React from 'react';

export interface SwipeGlyphProps extends Omit<React.SVGProps<SVGSVGElement>, 'width' | 'height'> {
    size?: number;
}

const TINT_OPACITY = 0.22;
const STROKE_WIDTH = 1.8;
const SLASH = 'M4 4l16 16';
const SLASH_GAP = 5;

const PIN_HEAD = 'M9.2 3.5h5.6l-.5 5.3 3 3.3c.5.6.1 1.5-.7 1.5H7.4c-.8 0-1.2-.9-.7-1.5l3-3.3-.5-5.3z';
const PIN_NEEDLE = 'M12 13.6v6.9';
const BELL_BODY = 'M6 16.2v-5a6 6 0 0 1 12 0v5l1.6 1.8H4.4L6 16.2z';
const BELL_CLAPPER = 'M10 20.6a2.3 2.3 0 0 0 4 0';
const DOOR = 'M13.5 4H7a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 7 20h6.5';
const DOOR_FILL = `${DOOR}z`;
const EXIT_SHAFT = 'M10.5 12h10';
const EXIT_HEAD = 'M17 8.3l3.7 3.7-3.7 3.7';
const BIN_LID = 'M4.5 6.5h15';
const BIN_HANDLE = 'M9.5 6.5V5A1.5 1.5 0 0 1 11 3.5h2A1.5 1.5 0 0 1 14.5 5v1.5';
const BIN_BODY = 'M6.5 6.5l.8 12.1A1.5 1.5 0 0 0 8.8 20h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12.1z';

interface Layer {
    d: string;
    tint?: boolean;
}

const Glyph = ({
    size = 20,
    layers,
    slashed = false,
    className,
    ...props
}: SwipeGlyphProps & { layers: Layer[]; slashed?: boolean }) => {
    const maskId = `swipe-glyph-${React.useId().replace(/[^\w-]/g, '')}`;
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className={className}
            {...props}
        >
            {slashed && (
                <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
                    <rect width="24" height="24" fill="white" />
                    <path d={SLASH} stroke="black" strokeWidth={SLASH_GAP} strokeLinecap="round" />
                </mask>
            )}
            <g
                mask={slashed ? `url(#${maskId})` : undefined}
                stroke="currentColor"
                strokeWidth={STROKE_WIDTH}
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                {layers.map(layer =>
                    layer.tint ? (
                        <path
                            key={`tint:${layer.d}`}
                            d={layer.d}
                            fill="currentColor"
                            fillOpacity={TINT_OPACITY}
                            stroke="none"
                            data-glyph-tint=""
                        />
                    ) : (
                        <path key={layer.d} d={layer.d} />
                    )
                )}
            </g>
            {slashed && (
                <path
                    d={SLASH}
                    stroke="currentColor"
                    strokeWidth={STROKE_WIDTH}
                    strokeLinecap="round"
                    data-glyph-slash=""
                />
            )}
        </svg>
    );
};

const PIN_LAYERS: Layer[] = [{ d: PIN_HEAD, tint: true }, { d: PIN_HEAD }, { d: PIN_NEEDLE }];
const BELL_LAYERS: Layer[] = [{ d: BELL_BODY, tint: true }, { d: BELL_BODY }, { d: BELL_CLAPPER }];

export const IconSwipePin = (props: SwipeGlyphProps) => <Glyph layers={PIN_LAYERS} {...props} />;

export const IconSwipeUnpin = (props: SwipeGlyphProps) => <Glyph layers={PIN_LAYERS} slashed {...props} />;

export const IconSwipeBell = (props: SwipeGlyphProps) => <Glyph layers={BELL_LAYERS} {...props} />;

export const IconSwipeBellOff = (props: SwipeGlyphProps) => <Glyph layers={BELL_LAYERS} slashed {...props} />;

export const IconSwipeLeave = (props: SwipeGlyphProps) => (
    <Glyph layers={[{ d: DOOR_FILL, tint: true }, { d: DOOR }, { d: EXIT_SHAFT }, { d: EXIT_HEAD }]} {...props} />
);

export const IconSwipeDelete = (props: SwipeGlyphProps) => (
    <Glyph layers={[{ d: BIN_BODY, tint: true }, { d: BIN_BODY }, { d: BIN_LID }, { d: BIN_HANDLE }]} {...props} />
);
