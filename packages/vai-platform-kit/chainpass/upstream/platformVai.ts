/** Platform identifiers only. Private ChainPass roots are not accepted here. */
export function parsePlatformVai(value:unknown):string|null{
 if(typeof value!=='string')return null;
 // Check ASCII before case normalization: Unicode lookalikes must not become identifiers.
 const input=value.trim();
 if(input.length===8&&/^[A-Za-z]{3}[0-9]{5}$/.test(input))return input.toUpperCase();
 if(input.length===9&&/^[A-Za-z]{3}-[0-9]{5}$/.test(input))return (input.slice(0,3)+input.slice(4)).toUpperCase();
 return null;
}
export function formatPlatformVai(value:string):string{
 const canonical=parsePlatformVai(value);
 return canonical?canonical.slice(0,3)+'-'+canonical.slice(3):value;
}
