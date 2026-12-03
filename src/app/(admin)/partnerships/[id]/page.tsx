import { canAccessPartnership } from "@/server/partnership-scope";
import {notFound} from "next/navigation";
import {requireUser} from "@/server/auth";
import {getProfile} from "@/server/profile";
import {createAdminClient} from "@/lib/supabase/admin";
import PartnershipDetail from "@/components/partnership-detail";
export default async function PartnershipPage({params}:{params:Promise<{id:string}>}){const user=await requireUser();const profile=await getProfile(user.id);const {id}=await params;const db=createAdminClient();const {data:p}=await db.from("partnerships").select("id,name,user_a_id,user_b_id,workspace_private").eq("id",id).maybeSingle();if(!p||!canAccessPartnership(p,user.id,profile?.role??"partner"))notFound();return <PartnershipDetail id={p.id} name={p.name} currentUserId={user.id} isAdmin={profile?.role==="admin"}/>}
