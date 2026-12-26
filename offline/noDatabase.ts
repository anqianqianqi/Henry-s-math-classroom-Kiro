/** Stands in for lib/supabase/client offline: nobody is signed in, so nothing is asked or saved. */
export const createClient = () => ({ auth: { getUser: async () => ({ data: { user: null } }) } })
