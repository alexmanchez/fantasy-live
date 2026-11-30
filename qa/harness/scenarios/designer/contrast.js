// WCAG contrast for main text/bg pairs in both themes, tokens parsed from preview styles.css
const fs=require('fs');const css=fs.readFileSync('C:/Users/user/FantasyLive-preview/styles.css','utf8');
function block(sel){const i=css.indexOf(sel);const j=css.indexOf('}',i);return css.slice(i,j)}
function tokens(b){const o={};for(const m of b.matchAll(/--([\w-]+):\s*([^;]+);/g))o[m[1]]=m[2].trim();return o}
const dark=tokens(block(':root{')),light={...dark,...tokens(block(':root[data-theme="light"]{'))};
function res(t,k,seen=0){let v=t[k];while(v&&v.startsWith('var(')&&seen++<5){v=t[v.slice(6,-1)]}return v}
function rgba(s){let m=s.match(/^#([0-9a-f]{6})$/i);if(m){const n=parseInt(m[1],16);return[n>>16,n>>8&255,n&255,1]}
 m=s.match(/rgba?\(([^)]+)\)/);if(m){const p=m[1].split(',').map(Number);return[p[0],p[1],p[2],p[3]??1]}return null}
const over=(f,b)=>[0,1,2].map(i=>f[i]*f[3]+b[i]*(1-f[3]));
const L=c=>{const a=c.map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*a[0]+.7152*a[1]+.0722*a[2]}
const cr=(a,b)=>{const x=L(a),y=L(b);return((Math.max(x,y)+.05)/(Math.min(x,y)+.05))}
const fgs=['tx','tx2','mut','dim','trail','me','me2','opp','live','pre','alert','alert-tx','gold','chart-a','chart-b','axis','line2','hov-line','bar'];
const bgs=['bg','card','card2','hov','me-bg','opp-bg','live-bg','alert-bg'];
const out=[];
for(const [name,t] of [['dark',dark],['light',light]]){
 const card=rgba(res(t,'card')),bg=rgba(res(t,'bg'));
 for(const f of fgs)for(const b of ['bg','card','card2','hov']){
  const bc=rgba(res(t,b)),fc=rgba(res(t,f));if(!bc||!fc)continue;
  const r=cr(over(fc,bc),bc.slice(0,3));out.push({theme:name,fg:f+' '+res(t,f),bg:b+' '+res(t,b),ratio:+r.toFixed(2)})}
 // tinted: pill text on its tint over card
 for(const [f,b] of [['live','live-bg'],['me','me-bg'],['opp','opp-bg'],['alert-tx','alert-bg'],['gold','gold-bg'],['pre','pre-bg'],['mut','card2']]){
  const bt=rgba(res(t,b)),fc=rgba(res(t,f));const bb=over(bt,card);const r=cr(fc.slice(0,3),bb);out.push({theme:name,fg:f+' '+res(t,f),bg:b+' on card',ratio:+r.toFixed(2)})}
 // button primary
 {const fc=rgba(res(t,'on-me')),bc=rgba(res(t,'me'));out.push({theme:name,fg:'on-me',bg:'me (primary btn)',ratio:+cr(fc.slice(0,3),bc.slice(0,3)).toFixed(2)})}
}
const fail=out.filter(o=>{const ui=/line2|hov-line|bar|axis|chart/.test(o.fg);return o.ratio<(ui?3:4.5)});
console.log('ALL',out.length);console.log(JSON.stringify(fail,null,0).replace(/\},/g,'},\n'));
console.log('--- key passing pairs');
for(const o of out.filter(o=>/^(tx|mut|dim|trail|me|opp|live) /.test(o.fg)&&/^card /.test(o.bg)))console.log(o.theme,o.fg,'on',o.bg,o.ratio);
