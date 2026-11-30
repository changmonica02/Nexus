import { control } from "./dashboard/styles";
import { categoryIcons } from "./finance/categories";

export default function CategoryAppearanceFields({icon,color,disabled,onChange}:{
 icon:string;color:string;disabled:boolean;onChange:(patch:{icon:string}|{color:string})=>void;
}){
 const icons=[...new Set([...categoryIcons,icon])];
 return <>
  <label className="grid gap-1">圖示<select className={control} value={icon} disabled={disabled} onChange={event=>onChange({icon:event.target.value})}>
   {icons.map(value=><option key={value}>{value}</option>)}
  </select></label>
  <label className="grid gap-1">顏色<input type="color" value={color} disabled={disabled} onChange={event=>onChange({color:event.target.value})}/></label>
 </>;
}
