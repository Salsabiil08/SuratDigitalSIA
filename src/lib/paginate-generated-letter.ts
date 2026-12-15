/** docx-preview resolves explicit Word breaks but does not flow long sections onto new pages. */
export function paginateGeneratedLetter(doc:Document=document) {
  const win=doc.defaultView;
  if(!win)return;
  for(const section of Array.from(doc.querySelectorAll<HTMLElement>('.docx-wrapper>section'))){
    const article=section.querySelector<HTMLElement>(':scope > article');
    const style=win.getComputedStyle(section);
    const height=parseFloat(style.minHeight);
    if(!article||!height||section.offsetHeight<=height+2||section.querySelectorAll(':scope > article').length!==1)continue;

    const pageTemplate=section.cloneNode(true) as HTMLElement;
    pageTemplate.querySelector(':scope > article')!.replaceChildren();
    const blocks=Array.from(article.children);
    article.replaceChildren();
    let page=section;
    let body=article;
    const fits=()=>page.offsetHeight<=height+2;
    const nextPage=()=>{
      const next=pageTemplate.cloneNode(true) as HTMLElement;
      page.after(next);
      page=next;
      body=next.querySelector<HTMLElement>(':scope > article')!;
    };

    for(let index=0;index<blocks.length;index++){
      const block=blocks[index]!;
      const following=blocks[index+1] as HTMLTableElement|undefined;
      if(block.tagName==='P'&&/^Disposisi(?:\s|:)/i.test(block.textContent?.trim()||'')
        && following?.tagName==='TABLE'&&following.rows.length===1
        && following.rows[0]!.cells.length===1&&!following.textContent?.trim()){
        const occupied=body.childElementCount>0;
        body.append(block,following);
        if(occupied&&!fits()){
          block.remove();
          following.remove();
          nextPage();
          body.append(block,following);
        }
        index++;
        continue;
      }
      body.append(block);
      if(fits())continue;
      block.remove();

      if(block.tagName==='TABLE'){
        const table=block as HTMLTableElement;
        const heading=Array.from(table.rows[0]?.cells||[],cell=>cell.textContent?.trim());
        const detail=table.rows.length>1&&heading.length===7
          && heading[0]==='No'&&heading[4]==='Bank'&&heading[6]==='Nominal (Rp)';
        if(detail){
          const template=table.cloneNode(true) as HTMLTableElement;
          for(const row of Array.from(template.rows).slice(1))row.remove();
          let chunk=template.cloneNode(true) as HTMLTableElement;
          body.append(chunk);
          for(const row of Array.from(table.rows).slice(1)){
            chunk.rows[0]!.parentElement!.append(row);
            if(fits())continue;
            row.remove();
            if(chunk.rows.length===1){
              chunk.remove();
              if(body.childElementCount===0){
                body.append(chunk);
                chunk.rows[0]!.parentElement!.append(row);
                continue;
              }
            }
            nextPage();
            chunk=template.cloneNode(true) as HTMLTableElement;
            chunk.rows[0]!.parentElement!.append(row);
            body.append(chunk);
          }
          continue;
        }
      }

      if(body.childElementCount)nextPage();
      body.append(block);
      if(fits()||block.tagName!=='P'||block.querySelector('img,svg,br,div'))continue;

      // Split an oversized text paragraph without dropping inline formatting or characters.
      let remainder=block;
      while(!fits()){
        const walker=doc.createTreeWalker(remainder,4);
        const nodes:Text[]=[];
        for(let node=walker.nextNode();node;node=walker.nextNode())nodes.push(node as Text);
        const length=nodes.reduce((total,node)=>total+node.length,0);
        if(length<2)break;
        const range=doc.createRange();
        range.selectNodeContents(remainder);
        const setEnd=(offset:number)=>{
          for(const node of nodes){
            if(offset<=node.length){range.setEnd(node,offset);return;}
            offset-=node.length;
          }
        };
        const probe=remainder.cloneNode(false) as Element;
        remainder.replaceWith(probe);
        let low=1;
        let high=length-1;
        let split=0;
        while(low<=high){
          const middle=Math.floor((low+high)/2);
          setEnd(middle);
          probe.replaceChildren(range.cloneContents());
          if(fits()){split=middle;low=middle+1;}else high=middle-1;
        }
        if(!split){probe.replaceWith(remainder);break;}
        const whitespace=remainder.textContent!.slice(0,split).search(/\s+\S*$/);
        if(whitespace>0)split=whitespace+1;
        setEnd(split);
        probe.replaceChildren(range.extractContents());
        nextPage();
        body.append(remainder);
      }
    }
  }
}
