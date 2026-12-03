import { control } from "./dashboard/styles";

export default function CategoryAppearanceFields({color, disabled, onChange}: {
  color: string; disabled: boolean; onChange: (patch: {color: string}) => void;
}) {
  return <label className="grid gap-1">顏色
    <input type="color" className={control} value={color} disabled={disabled}
      onChange={event=>onChange({color:event.target.value})}/>
  </label>;
}
