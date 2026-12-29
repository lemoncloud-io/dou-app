import * as React from 'react';

export interface IconMyCloudProps extends Omit<React.SVGProps<SVGSVGElement>, 'width' | 'height'> {
    size?: number;
}

const BACK =
    'M18 8.38816C19.0577 7.79831 20.4023 7.88035 21.3789 8.63674L30.8789 15.9973C31.5875 16.5463 31.9999 17.3751 32 18.2516V36.1074C32 37.7049 30.6569 39 29 39H10C8.34315 39 7 37.7049 7 36.1074V25.3005H18V8.38816Z';
const FRONT =
    'M12.1152 0.642281C13.2149 -0.214094 14.7851 -0.214094 15.8848 0.642281L26.8848 9.20958C27.5899 9.75878 28 10.5861 28 11.4602V32.1072C28 33.7048 26.6569 35 25 35H3C1.34315 35 0 33.7048 0 32.1072V11.4602C0 10.5861 0.41008 9.75878 1.11523 9.20958L12.1152 0.642281ZM5.30859 18.905C4.75631 18.905 4.30859 19.3367 4.30859 19.8693V22.0944C4.30881 22.6268 4.75644 23.0587 5.30859 23.0587H7.61621C8.1682 23.0585 8.61599 22.6267 8.61621 22.0944V19.8693C8.61621 19.3368 8.16833 18.9052 7.61621 18.905H5.30859ZM5.30859 12.674C4.75631 12.674 4.30859 13.1057 4.30859 13.6382V15.8634C4.30861 16.3959 4.75632 16.8277 5.30859 16.8277H7.61621C8.16832 16.8275 8.61619 16.3958 8.61621 15.8634V13.6382C8.61621 13.1058 8.16833 12.6742 7.61621 12.674H5.30859ZM11.7695 12.674C11.2172 12.674 10.7695 13.1057 10.7695 13.6382V15.8634C10.7696 16.3959 11.2173 16.8277 11.7695 16.8277H14.0771C14.6294 16.8276 15.0771 16.3959 15.0771 15.8634V13.6382C15.0771 13.1057 14.6294 12.674 14.0771 12.674H11.7695Z';

export const IconMyCloud = ({ size = 48, className, ...props }: IconMyCloudProps) => {
    const light = React.useId();

    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 48 48"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className={className}
            aria-hidden="true"
            {...props}
        >
            <g transform="translate(8 5)">
                <path d={BACK} className="fill-primary" />
                <path data-testid="my-cloud-shade" d={BACK} fill="#000000" fillOpacity={0.18} />
                <path d={FRONT} className="fill-primary" />
                <path data-testid="my-cloud-shade" d={FRONT} fill={`url(#${light})`} />
            </g>
            <defs>
                <linearGradient
                    id={light}
                    x1="13"
                    y1="16.3925"
                    x2="25.4089"
                    y2="33.2209"
                    gradientUnits="userSpaceOnUse"
                >
                    <stop stopColor="#ffffff" stopOpacity={0} />
                    <stop offset="1" stopColor="#ffffff" stopOpacity={0.45} />
                </linearGradient>
            </defs>
        </svg>
    );
};
