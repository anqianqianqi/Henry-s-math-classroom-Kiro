/* The fixed look every layout shares: on screen, in the PDFs and on the website. */
(root => {
  const CN = root.ClassNoteKit = root.ClassNoteKit || {layouts: {}, blocks: {}, css: {}};
  CN.css.base = String.raw`
:root,:host{color-scheme:light;--desk:#e9e2d5;--paper:#F6F0E6;--card:#FFFDF8;--g:#495F42;--o:#E69542;--b:#7F98C6;--ink:#2F332B;--mut:#62645c;--line:#DDD4C7}
*{box-sizing:border-box;min-width:0}[hidden]{display:none!important}
body,.web{margin:0;background:var(--desk);color:var(--ink);font:16px/1.55 "Aptos","Segoe UI","PingFang SC","Microsoft YaHei",system-ui,sans-serif;overflow-x:clip}
h1,h2,h3,p,ol,ul,figure{margin:0}img{max-width:100%;display:block}
.paper{max-width:860px;margin:12px auto 60px;background:var(--paper);padding:clamp(18px,5vw,52px);box-shadow:0 10px 34px #0002}
.top-line{display:grid;grid-template-columns:1fr 84px;gap:16px;align-items:center;border-bottom:2px solid var(--g);padding-bottom:16px}
h1{font-size:clamp(27px,5vw,38px);line-height:1.1;color:var(--g)}
.meta{color:var(--mut);margin-top:8px;font-size:15px}
.today{margin:18px 0 22px;font-size:17px}.today b{color:var(--g)}
.key{background:var(--g);color:#fff;border-radius:14px;padding:clamp(18px,4vw,30px)}
.key h2{font-size:17px;font-weight:600;color:#dfe8d6;margin-bottom:12px}
.key ol{list-style:none;padding:0;display:grid;gap:18px}
.key li{display:grid;grid-template-columns:34px 1fr auto;gap:4px 12px}
.key .n{width:32px;height:32px;border-radius:50%;background:var(--o);color:#2b1a05;font-weight:700;display:grid;place-items:center}
.key .h{font-weight:700;font-size:clamp(20px,3.4vw,25px);line-height:1.25}.key .p{grid-column:2;color:#eaf0e3}
section{margin-top:38px}.qh{font-size:24px;line-height:1.2;color:var(--g);margin-bottom:12px;display:flex;gap:.35em;align-items:baseline}
.qh>.tx{flex:1}.qh>b{white-space:nowrap}
.sum{border-top:2px solid var(--g);padding-top:22px}
.bk{position:relative;border-radius:12px;margin-top:10px}
.c{display:grid;grid-template-columns:48px 1fr;gap:14px;background:var(--card);border:1px solid var(--line);border-left:5px solid var(--k);border-radius:10px;padding:14px 16px}
.c>img{width:48px;height:48px}.c h3,.kind{font-size:15px;font-weight:700;color:var(--t,var(--k))}
.ask,.say{--k:var(--g)}.spark,.cat{--k:var(--o);--t:#9a5510}.check,.take{--k:#6F706A}.try{--k:var(--b);--t:#3f5a8d}.end{--k:var(--g);background:#e7ecdf}
.end .ln,.cat .ln:first-of-type{font-weight:600}
.lines{padding-left:22px}.ans{display:grid;grid-template-columns:auto 1fr;gap:6px}.src{font-size:13px;color:var(--mut);margin-top:3px}
.work{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 18px}
.work h3{font-size:15px;color:var(--g);margin-bottom:4px}
.work ol{list-style:none;padding:0;margin:0}.work li{display:grid;grid-template-columns:1fr auto;padding:7px 12px;border-left:3px solid var(--line);font-size:17px}
.work li.keystep{border-left-color:var(--o);background:#fbe9d3;border-radius:0 8px 8px 0}
.draw{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:12px}
.draw figure{background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden;display:flex;flex-direction:column}
figcaption{padding:7px 12px;font-size:14px;color:var(--mut)}
.shot{flex:1;display:grid;place-items:center;padding:12px;border:0;background:none;width:100%;position:relative;min-height:160px;color:var(--mut)}
.shot img{width:100%;height:auto;max-height:330px;object-fit:contain}
.blank{flex:1;min-height:190px;background:radial-gradient(#b9b19f 1.1px,transparent 1.3px) 0 0/20px 20px}
.log{background:#edf1f8;border:1px solid #c5d0e6;border-radius:10px;padding:14px 16px}
.log h3{font-size:15px;color:#3f5a8d;margin-bottom:6px}.log h3 small{font-weight:400;color:var(--mut)}
.log ul{list-style:none;padding:0}.log li{display:grid;grid-template-columns:56px 1fr;gap:4px 10px;padding:7px 0;border-top:1px solid #cfd8ea}
.log .when{color:var(--mut);font-size:14px}.log .who{color:#3f5a8d;font-weight:600;font-size:14px}
.tag{display:inline-block;font-size:13px;font-weight:600;border-radius:20px;padding:1px 10px;background:#d6e3ce;color:#2f4529}.tag.m{background:#f6dfc2;color:#6d3c08}
.foot{margin-top:28px;color:var(--mut);font-size:14px}
.katex{font-size:1.08em}
.web{background:none!important;overflow:visible}.web .paper{margin:0 auto;box-shadow:none}
@media(max-width:560px){.c{grid-template-columns:36px 1fr;gap:10px}.c>img{width:36px;height:36px}.top-line{grid-template-columns:1fr 60px}}
/* PDF: Letter, cream to the edges. The empty table head and foot repeat on every page and act as its margins. */
@page{size:letter;margin:0}
.print{background:var(--paper);font-size:14.5px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.print .sheet{width:100%;border-collapse:collapse}.print .sheet>thead td,.print .sheet>tfoot td{height:46px;padding:0}.print .sheet>tbody>tr>td{padding:0}
.print .paper{max-width:none;margin:0;padding:0 54px;box-shadow:none}
.print h1{font-size:32px}.print .key{padding:22px 26px}.print .key .h{font-size:21px}.print section{margin-top:28px}
.print .shot img{max-height:270px}.print .draw{grid-template-columns:1fr 1fr}.print .draw.one{grid-template-columns:1fr}
.print .bk,.print .key,.print .top-line,.print .lead{break-inside:avoid}.print .qh{break-after:avoid}
.print .log{break-inside:auto}.print .bk:has(.log){break-inside:auto}.print .log li{break-inside:avoid}.print .log h3{break-after:avoid}
.print .foot{display:none}.print .brandline{color:var(--mut);font-size:12px;text-align:center;vertical-align:bottom;padding:0 0 12px!important}
`;
})(globalThis);
