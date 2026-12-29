// Importa a biblioteca oficial do Supabase direto pela internet (sem instalar nada)
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = 'https://tidqauzowlqgrmworyqf.supabase.co';
const SUPABASE_PUBLIC_KEY = 'sb_publishable_qbFUD0Oaxvyf9PffKLJ5Yg_VRJWQnkK';

// Cria e exporta a conexão para ser usada em outros arquivos
export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY);