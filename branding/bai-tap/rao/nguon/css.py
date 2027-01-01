V="U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB"
LX="U+0100-02BA,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0"
FONTS='@font-face{font-family:BS;src:url("fonts/BigShoulders-Bold.ttf");font-weight:700}'
for w in (500,600,700):
    for s,u in (("latin-ext",LX),("vietnamese",V),("latin","U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+00D7")):
        FONTS+=f'@font-face{{font-family:BV;font-weight:{w};src:url("fonts/be-vietnam-pro-v12-{w}-{s}.woff2") format("woff2");unicode-range:{u}}}'
