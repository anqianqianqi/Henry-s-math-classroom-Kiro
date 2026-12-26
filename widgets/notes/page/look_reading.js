/* What a reading lesson adds to the shared look: a magazine page, marked with the teacher's pens. */
(root => {
  root.ClassNoteKit.css.reading = String.raw`
.reading{font-family:var(--font-body,"Segoe UI"),"Segoe UI","PingFang SC","Microsoft YaHei",system-ui,sans-serif;background:var(--paper)}
.reading h1,.reading .qh,.reading .key h2,.reading .key .h,.reading .words .w,.reading dt,.reading th,.reading .c h3,.reading .kind{font-family:var(--font-title,"Arial Narrow"),"Arial Narrow","PingFang SC","Microsoft YaHei",sans-serif}
.reading .top-line{margin:calc(-1*clamp(18px,5vw,52px)) calc(-1*clamp(18px,5vw,52px)) 0;padding:clamp(26px,6vw,54px) clamp(18px,5vw,52px) clamp(22px,4vw,36px);background:var(--night);color:var(--on-night);border:0;border-bottom:10px solid var(--o)}
.reading h1{color:inherit;font-size:clamp(38px,8vw,68px);line-height:.98;font-weight:800;text-wrap:balance}
.reading .meta{color:var(--accent-night);font-weight:600}
.reading .today{font-size:clamp(18px,2.6vw,21px);line-height:1.5;margin:26px 0}.reading .today b{color:var(--main-text)}
.reading .key{background:var(--g);color:var(--on-main);border-radius:4px}.reading .key h2{color:inherit;font-size:20px}
.reading .key .n{background:var(--o);color:var(--on-accent);border-radius:4px;font-family:var(--font-title,inherit);font-size:20px}
.reading .key .h{font-size:clamp(23px,4vw,30px);line-height:1.15}.reading .key .p{color:inherit}.reading .key .quiet{color:inherit}
.reading section{margin-top:46px}.reading .qh{font-size:clamp(27px,4.6vw,36px);line-height:1.05;font-weight:800;color:var(--ink);text-wrap:balance}
.reading .qh>b{color:var(--main-text);display:block;font-size:.62em;margin-bottom:5px}.reading .qh{display:block;position:relative}.reading .parts{position:absolute;right:0;top:0}
.reading [lang^=zh]{line-break:strict}.reading h1 [lang^=zh]{line-height:1.12}.reading .c .tx{font-size:17px}.reading .c.end .tx{font-size:20px}
.reading .sum{border-top:0;padding:0}.reading .bk{margin-top:14px;border-radius:4px}
.reading .c,.reading .draw figure,.reading .log,.reading .read,.reading .words li,.reading .four>div{border-radius:4px}
.reading .c{border:0;border-top:4px solid var(--k);--k:var(--g);--t:var(--main-text)}
.reading .c h3,.reading .kind{font-size:18px}.reading .c.spark,.reading .c.cat{--k:var(--b);--t:var(--b)}.reading .c.try{--k:var(--o);--t:var(--ink)}
.reading .c.end{background:var(--card);--k:var(--o);--t:var(--ink)}.reading .c.end .ln{font-size:20px;line-height:1.4}
.read{background:var(--card);padding:clamp(18px,4vw,34px)}
.read .line{font-size:clamp(20px,3vw,25px);line-height:1.95}.read .line+.line{margin-top:10px}
.read .zh,.words .zh{display:block;color:var(--b);font-size:.72em;line-height:1.6}
.words .zh{font-size:1em}
.mk{background:none;color:inherit;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.mk.circle{border:3px solid var(--mk);border-radius:52% 48% 50% 50%/60% 55% 48% 52%;padding:0 .35em .06em;margin:0 -.05em}
.mk.box{border:3px solid var(--mk);padding:0 .22em .04em}
.mk.highlight{background:linear-gradient(transparent 12%,var(--mk) 12% 88%,transparent 88%);padding:0 .1em}
.mk.underline{border-bottom:3px solid var(--mk)}
.mk.bracket:before,.mk.bracket:after{color:var(--ink);background:var(--mk);font-weight:700;padding:.08em .16em;border-radius:3px;line-height:1}
.mk.bracket:before{content:"[";margin-right:.14em}.mk.bracket:after{content:"]";margin-left:.14em}
.legend{display:flex;flex-wrap:wrap;gap:8px 20px;margin-top:20px;padding-top:12px;border-top:1px solid var(--line);font-size:15px;color:var(--b)}
.legend .mk{color:var(--ink)}
.words h3{font-size:18px;color:var(--main-text);margin-bottom:8px;font-family:var(--font-title,inherit)}
.words ul{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr));gap:12px}
.words li{background:var(--card);padding:16px 18px 18px;border-bottom:4px solid var(--g)}
.words li:only-child{grid-column:1/-1}
.words .w{font-size:32px;font-weight:800;line-height:1.1;display:flex;justify-content:space-between}
.words .how{display:flex;flex-wrap:wrap;gap:0 10px;color:var(--b);margin:2px 0 8px}.words .m{font-weight:600}
.words .s{margin-top:10px;font-size:15px;line-height:1.7;border-top:1px solid var(--line);padding-top:8px}
.four{margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:12px}
.four>div{background:var(--card);padding:14px 18px;display:grid;grid-template-columns:84px 1fr;gap:12px;align-items:baseline}
.four dt{font-size:27px;font-weight:800;color:var(--main-text);line-height:1.1}.four dd{margin:0}[lang^=zh] .four dt{font-size:21px}
.compare{background:var(--card);overflow-x:auto}.compare table{width:100%;border-collapse:collapse}
.compare th{background:var(--night);color:var(--on-night);font-size:21px;line-height:1.15;text-align:left;padding:12px 16px;vertical-align:bottom}
.compare td{padding:11px 16px;border-top:1px solid var(--line);vertical-align:top}.compare td+td,.compare th+th{border-left:1px solid var(--line)}
.reading .log{background:var(--card);border:1px dashed var(--b)}.reading .log h3,.reading .log .who{color:var(--b)}.reading .log li{border-color:var(--line)}
.reading .blank{background:repeating-linear-gradient(transparent 0 36px,var(--line) 36px 38px)}
@media(max-width:560px){.reading .top-line{grid-template-columns:1fr 48px}}
.print.reading .top-line{margin:-46px -54px 0;padding:44px 54px 26px}.print.reading h1{font-size:46px}.print.reading .read .line{font-size:19px;line-height:1.9}
.print.reading .words ul{grid-template-columns:1fr 1fr}.print.reading .four{grid-template-columns:1fr 1fr}.print.reading .words li,.print.reading .four>div{break-inside:avoid}
.print.reading .bk:has(.words){break-inside:auto}.print.reading .words .w{font-size:26px}.print.reading .key .h{font-size:23px}.print.reading .qh{font-size:27px}
`;
})(globalThis);
