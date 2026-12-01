const L=h=>{const n=parseInt(h.slice(1),16);return[n>>16,n>>8&255,n&255].map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0)};
const cr=(a,b)=>{const x=L(a),y=L(b);return +((Math.max(x,y)+.05)/(Math.min(x,y)+.05)).toFixed(2)};
console.log('dark dim #8493b3 on hov #1b2842',cr('#8493b3','#1b2842'),'on card2',cr('#8493b3','#152038'));
console.log('dark line2 #4a5f88 on card',cr('#4a5f88','#0e1729'),' #51668f',cr('#51668f','#0e1729'));
for(const c of ['#087a4d','#077a4b','#067045'])console.log('light me',c,'on white',cr(c,'#ffffff'),'on bg',cr(c,'#eef0ec'),'on card2',cr(c,'#f2f4f0'),'white on it',cr('#ffffff',c));
console.log('light dim #5f6972 on hov #e6e9e3',cr('#5f6972','#e6e9e3'),' on bg',cr('#5f6972','#eef0ec'));
console.log('light gold #8f5606 on bg',cr('#8f5606','#eef0ec'));
console.log('light line2 #8a9486 on white',cr('#8a9486','#ffffff'),' #8c968a',cr('#8c968a','#ffffff'));
