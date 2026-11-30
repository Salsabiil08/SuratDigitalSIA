'use client';

import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import type { ChartPoint } from '@/server/admin-monitoring';

const palette=['#b30b0b','#e75e25','#1f6373','#86614b','#5f738a','#7b4061','#5a6350'];
type ChartType='line'|'donut'|'horizontal'|'process';
export type InteractivePoint=ChartPoint&{href:string};

export function MonitoringChart({title,description,points,kind}:{
  title:string;description?:string;points:InteractivePoint[];kind:ChartType;
}) {
  const router=useRouter();
  const total=points.reduce((sum,point)=>sum+point.value,0);
  const formatter=(value:unknown)=>{
    const count=Number(value);
    return [`${count.toLocaleString('id-ID')} (${total?Math.round(count/total*100):0}%)`,'Jumlah'];
  };
  const open=(key:string)=>{
    const point=points.find(row=>row.key===key);
    if(point)router.push(point.href);
  };
  const tooltip=<Tooltip formatter={formatter} cursor={{fill:'#f7efed'}} contentStyle={{fontSize:12,borderRadius:8}}/>;
  return <Card className="min-w-0 p-4">
    <h2 className="text-sm font-semibold">{title}</h2>
    {description&&<p className="mt-0.5 text-xs text-neutral-600">{description}</p>}
    {!total?<p className="grid min-h-40 place-items-center text-sm text-neutral-600">Tidak ada data pada filter ini.</p>:<>
      <div className="mt-3 h-48 min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {kind==='line'?<LineChart data={points} margin={{top:8,right:16,bottom:0,left:0}} onClick={event=>{
            const point=points.find(row=>row.label===String(event?.activeLabel??''));
            if(point)open(point.key);
          }}>
            <CartesianGrid stroke="#eee4e1" vertical={false}/>
            <XAxis dataKey="label" tick={{fontSize:11}} minTickGap={16}/>
            <YAxis allowDecimals={false} width={30} tick={{fontSize:11}}/>
            {tooltip}
            <Line type="linear" dataKey="value" stroke={palette[0]} strokeWidth={2.5} dot={{r:4,cursor:'pointer'}} isAnimationActive={false}/>
          </LineChart>:kind==='donut'?<PieChart>
            <Pie data={points} dataKey="value" nameKey="label" innerRadius="53%" outerRadius="80%" paddingAngle={3}
              isAnimationActive={false} onClick={(_,index)=>open(points[index]?.key||'')} style={{cursor:'pointer'}}>
              {points.map((point,index)=><Cell key={point.key} fill={palette[index%palette.length]}/>)}
            </Pie>
            {tooltip}
          </PieChart>:<BarChart data={points} layout="vertical" margin={{top:5,right:12,bottom:0,left:0}}>
            <CartesianGrid stroke="#eee4e1" horizontal={false}/>
            <XAxis type="number" allowDecimals={false} tick={{fontSize:11}}/>
            <YAxis type="category" dataKey="label" width={112} tick={{fontSize:10}} interval={0}/>
            {tooltip}
            <Bar dataKey="value" fill={kind==='process'?palette[2]:palette[0]} radius={[0,4,4,0]} barSize={13}
              isAnimationActive={false} onClick={(_,index)=>open(points[index]?.key||'')} style={{cursor:'pointer'}}/>
          </BarChart>}
        </ResponsiveContainer>
      </div>
      <ul className="mt-3 flex max-h-24 flex-wrap gap-1.5 overflow-auto" aria-label={title+' — filter riwayat'}>
        {points.map((point,index)=><li key={point.key}>
          <Link href={point.href} className="flex items-center gap-1.5 rounded-md border border-neutral-200 px-2 py-1 text-[11px] hover:bg-neutral-100">
            <span className="h-2 w-2 rounded-full" style={{backgroundColor:kind==='donut'?palette[index%palette.length]:kind==='process'?palette[2]:palette[0]}} aria-hidden="true"/>
            {point.label} <span className="font-semibold">{point.value}</span>
            <span className="text-neutral-600">({Math.round(point.value/total*100)}%)</span>
          </Link>
        </li>)}
      </ul>
    </>}
  </Card>;
}
