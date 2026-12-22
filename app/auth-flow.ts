export function callbackType(hash:string,search:string){
 const fragment=new URLSearchParams(hash.replace(/^#/,""))
 const query=new URLSearchParams(search)
 if([fragment,query].some(p=>p.has('error')||p.has('error_code')||p.has('error_description')))return 'error'
 if(fragment.get('type')==='signup')return 'signup'
 return 'normal'
}
export function signupProblem(password:string,confirmation:string){
 if(password.length<8)return 'Use at least 8 characters for your password.'
 if(password!==confirmation)return 'The passwords don’t match. Please check both fields.'
 return ''
}
type Identity={id:string;email_confirmed_at?:string}
export async function verifiedSignup(token:string,session:{access_token:string;user:Identity}|null,verify:()=>Promise<{error:unknown;data:{user:Identity|null}}>){
 if(!token||!session||session.access_token!==token)return false
 const result=await verify()
 return !result.error&&!!result.data.user?.email_confirmed_at&&result.data.user.id===session.user.id
}
