(function(){
  var page=document.querySelector('.cv-page'); if(!page) return;
  var bar=document.createElement('div'); bar.className='cvtb'; bar.setAttribute('role','toolbar');
  function el(t,c,x){var e=document.createElement(t); if(c)e.className=c; if(x)e.textContent=x; return e;}
  var back=el('a','', '\u2190 All templates'); back.href='/template-library';
  var seoH=document.querySelector('.cv-seo-h1'); var title=el('span','cvtb-t', seoH?(seoH.getAttribute('data-label')||seoH.textContent):(document.title||'').replace(/\s*[|-]\s*CVotter$/,''));
  var sz=el('div','cvtb-sz'); var a4=el('button','','A4'), lt=el('button','','US Letter');
  function set(k){page.classList.remove('cv-a4','cv-letter'); page.classList.add(k==='A4'?'cv-a4':'cv-letter'); a4.classList.toggle('cvtb-on',k==='A4'); lt.classList.toggle('cvtb-on',k!=='A4'); try{localStorage.setItem('cv-size',k)}catch(e){}}
  a4.onclick=function(){set('A4')}; lt.onclick=function(){set('L')};
  sz.appendChild(a4); sz.appendChild(lt);
  var pr=el('button','cvtb-pri','Print / Save as PDF'); pr.onclick=function(){var go=function(){window.print()}; if(document.fonts&&document.fonts.ready) document.fonts.ready.then(go,go); else go();};
  var dl=el('button','','Download HTML');
  dl.onclick=function(){
    var clone=document.documentElement.cloneNode(true);
    var rm=clone.querySelectorAll('.cvtb,script,link[href*="cv-toolbar"]'); for(var i=0;i<rm.length;i++) rm[i].remove();
    // SEO-only markup is not part of the user's resume: drop it, and give the name back its <h1>.
    var seo=clone.querySelectorAll('.cv-seo-h1,link[rel="canonical"],meta[property^="og:"],meta[name^="twitter:"]'); for(var j=0;j<seo.length;j++) seo[j].remove();
    var nm=clone.querySelector('p.cv-name'); if(nm){var h1=document.createElement('h1'); for(var k=0;k<nm.attributes.length;k++) h1.setAttribute(nm.attributes[k].name,nm.attributes[k].value); h1.innerHTML=nm.innerHTML; nm.replaceWith(h1);}
    var css=new XMLHttpRequest(); css.open('GET','/templates/library/cvotter-resume.css?v=20261204'); 
    css.onload=function(){
      var l=clone.querySelector('link[href*="cvotter-resume.css"]'); if(l){var s=document.createElement('style'); s.textContent=css.responseText.replace(/url\("\/fonts\//g,'url("'+location.origin+'/fonts/'); l.replaceWith(s);}
      var blob=new Blob(['<!DOCTYPE html>\n'+clone.outerHTML],{type:'text/html'});
      var a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=(location.pathname.split('/').slice(-3).join('-')||'resume.html'); document.body.appendChild(a); a.click(); a.remove();
    }; css.send();
  };
  // "Use this template": opens the CVotter editor with this page's role and level (sign up / log in first if needed).
  var mp=location.pathname.match(/\/templates\/library\/([a-z0-9-]+)\/([a-z0-9-]+)\/([a-z0-9-]+)\.html$/);
  var use=null; if(mp){use=el('a','cvtb-use','Use this template \u2192'); use.href='/use-template?t='+encodeURIComponent(mp[1]+'--'+mp[2]+'--'+mp[3]); use.rel='nofollow';}
  var hint=el('div','cvtb-h','Click any text to edit. For an ATS-friendly PDF choose "Save as PDF" and turn off "Headers and footers" in the print dialog.');
  [back,title,sz,dl,pr,use,hint].forEach(function(n){if(n)bar.appendChild(n)});
  document.body.insertBefore(bar,document.body.firstChild);
  var saved='A4'; try{saved=localStorage.getItem('cv-size')||'A4'}catch(e){} set(saved==='L'?'L':'A4');
})();
