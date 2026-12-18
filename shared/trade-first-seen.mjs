const ID_FIELDS = ['apt','umd','bonbun','bubun','area','amt','ym','d','floor','build','direct','ownership'];

export function tradeIdentity(item){
  return JSON.stringify(ID_FIELDS.map(key=>item?.[key]??null));
}

const hasLot = row => Boolean(row.bonbun || row.bubun);
const withoutLot = row => tradeIdentity({...row, bonbun:null, bubun:null});

// 지번까지 일치하는 거래를 먼저 한 건씩 소비한다. 지번이 새로 채워진 경우에만
// 구형 자료를 사용하며, 후보 지번이 여럿이면 서로 다른 거래를 섞지 않는다.
export function preserveTradeFirstSeen(previousItems,currentItems,seenAt=new Date().toISOString()){
  const queues=new Map(), lots=new Map();
  for(const row of previousItems||[]){
    const key=tradeIdentity(row);
    if(!queues.has(key)) queues.set(key,[]);
    queues.get(key).push(row);
  }
  const rows=currentItems||[];
  const matches=rows.map(row=>queues.get(tradeIdentity(row))?.shift());
  rows.forEach((row,i)=>{
    if(matches[i] || !hasLot(row)) return;
    const key=withoutLot(row);
    if(!lots.has(key)) lots.set(key,new Set());
    lots.get(key).add(tradeIdentity(row));
  });
  return rows.map((row,i)=>{
    let previous=matches[i];
    if(!previous && hasLot(row)){
      const key=withoutLot(row);
      if(lots.get(key)?.size===1) previous=queues.get(key)?.shift();
    }
    if(!previous) return {...row,firstSeenAt:seenAt};
    const result={...row};
    if(previous.firstSeenAt) result.firstSeenAt=previous.firstSeenAt;
    else delete result.firstSeenAt;
    return result;
  });
}
