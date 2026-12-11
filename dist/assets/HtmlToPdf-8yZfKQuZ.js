import{A as e,I as t,T as n,i as r,k as i,l as a,n as o,o as s,r as c,s as l,t as u}from"./index-yEjCgx-k.js";import{n as d}from"./es-CpI_8JpA.js";import{T as f,f as p,i as m,m as h,p as g}from"./hooks-D4svl74S.js";import{a as _,i as v,n as y,t as b}from"./domToPdf-vrzVBEol.js";var x={name:`file-code`,size:24,node:[[`path`,{d:`M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z`,key:`1oefj6`}],[`path`,{d:`M14 2v5a1 1 0 0 0 1 1h5`,key:`wfsgrz`}],[`path`,{d:`M10 12.5 8 15l2 2.5`,key:`1tg20x`}],[`path`,{d:`m14 12.5 2 2.5-2 2.5`,key:`yinavb`}]]};x.node;var S=i(x),C=t(e(),1),w=a(),T=`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  body { font-family: Georgia, serif; color: #222; line-height: 1.55; }
  h1 { color: #22333b; border-bottom: 3px solid #c6ac8f; padding-bottom: 6px; }
  table { border-collapse: collapse; width: 100%; margin: 16px 0; }
  th { background: #22333b; color: #eae0d5; text-align: left; }
  th, td { padding: 8px 10px; border: 1px solid #c6ac8f; }
  .note { background: #f4ece3; border-left: 4px solid #5e503f; padding: 10px 14px; }
</style>
</head>
<body>
  <h1>Quarterly report</h1>
  <p>This page was converted from <b>HTML</b> to <i>PDF</i> directly in your browser.</p>
  <table>
    <tr><th>Region</th><th>Q1</th><th>Q2</th></tr>
    <tr><td>North</td><td>1,200</td><td>1,540</td></tr>
    <tr><td>South</td><td>980</td><td>1,105</td></tr>
  </table>
  <p class="note">Tip: scripts are not executed — use static HTML and CSS.</p>
</body>
</html>`;function E(){let e=m(),[t,i]=(0,C.useState)(`code`),[a,x]=(0,C.useState)(T),[E,D]=(0,C.useState)(``),[O,k]=(0,C.useState)({pageSize:`a4`,orientation:`portrait`,marginPt:36}),[A,j]=(0,C.useState)(null),M=(0,C.useRef)(null),[N,P]=(0,C.useState)(500),F=y(O),I=(0,C.useMemo)(()=>/<html[\s>]/i.test(a)?a:`<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;margin:0}</style></head><body>${a}</body></html>`,[a]),L=()=>{let e=M.current?.contentDocument;e&&P(Math.max(200,Math.min(2e3,e.documentElement.scrollHeight)))};return(0,C.useEffect)(()=>{let e=setTimeout(L,400);return()=>clearTimeout(e)},[I,F]),A?(0,w.jsx)(p,{title:`PDF created`,files:A,onReset:()=>j(null),resetLabel:`Edit HTML`}):(0,w.jsxs)(`div`,{className:`workspace`,children:[(0,w.jsxs)(`div`,{className:`stack`,children:[(0,w.jsxs)(r,{title:`HTML source`,actions:(0,w.jsx)(s,{value:t,onChange:i,options:[{value:`code`,label:`Paste code`,icon:n},{value:`file`,label:`Upload file`,icon:S}]}),children:[t===`file`&&(0,w.jsx)(g,{compact:!0,accept:`.html,.htm,text/html`,onFiles:async e=>{x(await e[0].text()),D(e[0].name)},label:E?`Replace ${E}`:`Choose .html file`}),(0,w.jsx)(o,{children:(0,w.jsx)(`textarea`,{value:a,onChange:e=>x(e.target.value),rows:12,spellCheck:!1,"aria-label":`HTML code`})})]}),(0,w.jsxs)(r,{title:`Preview`,children:[(0,w.jsx)(`div`,{className:`html-frame-wrap`,children:(0,w.jsx)(`iframe`,{ref:M,title:`HTML preview`,sandbox:`allow-same-origin`,srcDoc:I,onLoad:L,style:{width:F,height:N}})}),(0,w.jsx)(`p`,{className:`muted small`,children:`Shown at the printable width of the chosen page. Scripts are disabled; external images and fonts load only if their servers allow it.`})]})]}),(0,w.jsx)(`aside`,{children:(0,w.jsxs)(r,{title:`PDF settings`,children:[(0,w.jsx)(_,{value:O,onChange:k}),(0,w.jsx)(l,{task:e}),(0,w.jsx)(u,{size:`lg`,icon:n,onClick:()=>e.run(async({progress:e})=>{let t=M.current?.contentDocument;if(!t)throw Error(`The preview is not ready yet.`);await v(t.documentElement);let n=await d.create(),r=await b(n,t.documentElement,O,t=>e(t,`Rendering pages…`)),i=await n.save();j([{name:`${E?h(E):`page`}.pdf`,blob:f(i),note:`${r} page${r>1?`s`:``}`}])}),loading:e.busy,disabled:!a.trim(),children:`Convert to PDF`}),(0,w.jsx)(c,{children:`Pages are rendered as high-resolution images, so text in the PDF is not selectable.`})]})})]})}export{E as default};