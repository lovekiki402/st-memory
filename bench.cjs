const db=require('./server/index.cjs').open(':memory:')
for(const n of [1000,10000,50000]){
 const rows=Array.from({length:n},(_,i)=>'第'+i+'天，林夏去旧图书馆拿铜钥匙')
 db.sync('a',{rev:db.state('a').rev,start:0,rows})
 const times=Array.from({length:100},()=>{
  const begin=performance.now()
  db.search('a','林夏的铜钥匙和旧图书馆')
  return performance.now()-begin
 }).sort((a,b)=>a-b)
 console.log(n,'P50/P95 ms',times[49].toFixed(3),times[94].toFixed(3))
}
db.close()
