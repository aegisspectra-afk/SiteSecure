import { Input, Select } from "@site-secure/ui";
import { useState } from "react";
import { he } from "../../i18n/he";
import { ISRAELI_BANKS, isListedBank } from "../../lib/israeli-banks";

const OTHER = "__other__";

/**
 * Bank picker: native select (best on mobile) with the Israeli banks + "other".
 * Stores the bank NAME as plain text — same field/contract as before. A saved value
 * that is not on the list opens in "other" mode so nothing is lost.
 */
export function BankNameField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (name: string) => void;
}) {
  const [otherChosen, setOtherChosen] = useState(false);
  const trimmed = value.trim();
  const isOther = otherChosen || (trimmed !== "" && !isListedBank(value));
  const selectValue = isOther ? OTHER : value;

  return (
    <>
      <Select
        id={id}
        label={he.companyBankName}
        value={selectValue}
        onChange={(ev) => {
          const next = ev.target.value;
          if (next === OTHER) {
            setOtherChosen(true);
            if (isListedBank(value)) onChange("");
            return;
          }
          setOtherChosen(false);
          onChange(next);
        }}
      >
        <option value="">{he.companyBankPlaceholder}</option>
        {ISRAELI_BANKS.map((bank) => (
          <option key={bank.code} value={bank.name}>
            {bank.name} ({bank.code})
          </option>
        ))}
        <option value={OTHER}>{he.companyBankOther}</option>
      </Select>
      {isOther ? (
        <Input
          id={`${id}-other`}
          label={he.companyBankOtherName}
          value={value}
          onChange={(ev) => onChange(ev.target.value)}
          autoComplete="off"
        />
      ) : null}
    </>
  );
}
