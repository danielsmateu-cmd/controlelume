import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Plus, Edit2, Save, X, Search, CalendarDays, Users, Bus, Clock, Check, Printer, Zap, FileText } from 'lucide-react';
import clsx from 'clsx';

function Funcionarios() {
    const { canEdit, canView } = useAuth();
    
    // UI State
    const [activeTab, setActiveTab] = useState('cadastro'); // 'cadastro' | 'ponto'
    const [isLoading, setIsLoading] = useState(true);

    // Data State
    const [funcionarios, setFuncionarios] = useState([]);
    
    // Cadastro State
    const [isEditingFunc, setIsEditingFunc] = useState(false);
    const [currentFunc, setCurrentFunc] = useState(null);
    const [funcForm, setFuncForm] = useState({ 
        nome: '', 
        cargo: '', 
        tipo_remuneracao: 'hora', 
        salario_mensal: 0, 
        valor_vt_diario: 0, 
        valor_hora: 0, 
        ativo: true 
    });
    const [searchFunc, setSearchFunc] = useState('');

    // Ponto State
    const [selectedFuncId, setSelectedFuncId] = useState('');
    const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
    const [registros, setRegistros] = useState([]);
    const [savingPonto, setSavingPonto] = useState(false);

    // Print config: { blank: boolean, noName: boolean }
    const [printConfig, setPrintConfig] = useState({ blank: false, noName: false });

    const handlePrint = (config = { blank: false, noName: false }) => {
        setPrintConfig(config);
        setTimeout(() => {
            window.print();
        }, 80);
    };

    useEffect(() => {
        const handleAfterPrint = () => {
            setPrintConfig({ blank: false, noName: false });
        };
        window.addEventListener('afterprint', handleAfterPrint);
        return () => window.removeEventListener('afterprint', handleAfterPrint);
    }, []);

    // Auto-fill state
    const [defaultTimes, setDefaultTimes] = useState(() => {
        const saved = localStorage.getItem('lume_ponto_default_times');
        return saved ? JSON.parse(saved) : { entrada: '08:00', inicio_descanso: '12:00', fim_descanso: '13:00', saida: '17:00' };
    });

    useEffect(() => {
        localStorage.setItem('lume_ponto_default_times', JSON.stringify(defaultTimes));
    }, [defaultTimes]);

    useEffect(() => {
        loadFuncionarios();
    }, []);

    useEffect(() => {
        if (activeTab === 'ponto' && selectedFuncId) {
            loadRegistros();
        }
    }, [activeTab, selectedFuncId, selectedMonth, selectedYear]);

    const loadFuncionarios = async () => {
        setIsLoading(true);
        const data = await api.getFuncionarios();
        setFuncionarios(data || []);
        if (data && data.length > 0 && !selectedFuncId) {
            setSelectedFuncId(data[0].id);
        }
        setIsLoading(false);
    };

    const loadRegistros = async () => {
        setIsLoading(true);
        const data = await api.getRegistrosPonto(selectedFuncId, selectedYear, selectedMonth);
        setRegistros(data || []);
        setIsLoading(false);
    };

    const handleSaveFuncionario = async (e) => {
        e.preventDefault();
        if (!canEdit) return alert('Sem permissão!');
        if (!funcForm.nome) return alert('Nome é obrigatório');

        setIsLoading(true);
        try {
            await api.saveFuncionario({
                ...(isEditingFunc ? { id: currentFunc.id } : {}),
                nome: funcForm.nome,
                cargo: funcForm.cargo,
                tipo_remuneracao: funcForm.tipo_remuneracao || 'hora',
                salario_mensal: parseFloat(funcForm.salario_mensal) || 0,
                valor_vt_diario: parseFloat(funcForm.valor_vt_diario) || 0,
                valor_hora: parseFloat(funcForm.valor_hora) || 0,
                ativo: funcForm.ativo
            });
            await loadFuncionarios();
            setIsEditingFunc(false);
            setFuncForm({ 
                nome: '', 
                cargo: '', 
                tipo_remuneracao: 'hora', 
                salario_mensal: 0, 
                valor_vt_diario: 0, 
                valor_hora: 0, 
                ativo: true 
            });
        } catch (err) {
            alert('Erro ao salvar funcionário');
        } finally {
            setIsLoading(false);
        }
    };

    const handleEditFuncClick = (func) => {
        setCurrentFunc(func);
        setFuncForm({
            nome: func.nome,
            cargo: func.cargo,
            tipo_remuneracao: func.tipo_remuneracao || (func.salario_mensal > 0 ? 'fixo' : 'hora'),
            salario_mensal: func.salario_mensal || 0,
            valor_vt_diario: func.valor_vt_diario || 0,
            valor_hora: func.valor_hora || 0,
            ativo: func.ativo !== false
        });
        setIsEditingFunc(true);
    };

    const toggleFuncAtivo = async (func) => {
        if (!canEdit) return;
        try {
            await api.saveFuncionario({ ...func, ativo: !func.ativo });
            loadFuncionarios();
        } catch (err) {
            alert('Erro ao atualizar status');
        }
    };

    const handlePontoChange = async (dateStr, field, value) => {
        if (!canEdit) return;
        
        // Find existing record or create optimistic one
        const existing = registros.find(r => r.data === dateStr) || {
            funcionario_id: selectedFuncId,
            data: dateStr,
            horario_entrada: null,
            inicio_descanso: null,
            fim_descanso: null,
            horario_saida: null,
            falta: false,
            horas_extras: 0,
            multiplicador_extra: 1.5,
            recebeu_vt: false,
            observacoes: ''
        };


        const updated = { ...existing, [field]: value };
        
        // Optimistic update in UI
        setRegistros(prev => {
            const idx = prev.findIndex(r => r.data === dateStr);
            if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = updated;
                return copy;
            }
            return [...prev, updated];
        });

        // Save to DB
        try {
            setSavingPonto(true);
            const saved = await api.upsertRegistroPonto(updated);
            // Re-update with real DB data just in case
            setRegistros(prev => {
                const idx = prev.findIndex(r => r.data === dateStr);
                if (idx >= 0) {
                    const copy = [...prev];
                    copy[idx] = saved;
                    return copy;
                }
                return [...prev, saved];
            });
        } catch (err) {
            alert('Erro ao salvar registro.');
            loadRegistros(); // revert
        } finally {
            setSavingPonto(false);
        }
    };

    const handleFillDay = async (dateStr) => {
        if (!canEdit) return;
        
        const existing = registros.find(r => r.data === dateStr) || {
            funcionario_id: selectedFuncId,
            data: dateStr,
            falta: false,
            horas_extras: 0,
            multiplicador_extra: 1.5,
            recebeu_vt: false,
            observacoes: ''
        };

        const updated = {
            ...existing,
            horario_entrada: defaultTimes.entrada,
            inicio_descanso: defaultTimes.inicio_descanso,
            fim_descanso: defaultTimes.fim_descanso,
            horario_saida: defaultTimes.saida,
        };

        // Optimistic
        setRegistros(prev => {
            const idx = prev.findIndex(r => r.data === dateStr);
            if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = updated;
                return copy;
            }
            return [...prev, updated];
        });

        try {
            setSavingPonto(true);
            const saved = await api.upsertRegistroPonto(updated);
            setRegistros(prev => {
                const idx = prev.findIndex(r => r.data === dateStr);
                if (idx >= 0) {
                    const copy = [...prev];
                    copy[idx] = saved;
                    return copy;
                }
                return [...prev, saved];
            });
        } catch (err) {
            alert('Erro ao preencher o dia.');
            loadRegistros();
        } finally {
            setSavingPonto(false);
        }
    };

    const handleFillMonth = async () => {
        if (!canEdit) return;
        const confirm = window.confirm('Deseja preencher automaticamente todos os dias ÚTEIS vazios com o horário padrão?');
        if (!confirm) return;

        setSavingPonto(true);
        try {
            const updates = [];
            
            // Generate days for selected month (same logic as below)
            const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
            const daysArrayTemp = Array.from({ length: daysInMonth }, (_, i) => {
                const day = i + 1;
                const d = new Date(selectedYear, selectedMonth - 1, day);
                return {
                    dateStr: `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
                    isWeekend: d.getDay() === 0 || d.getDay() === 6
                };
            });

            for (const day of daysArrayTemp) {
                if (day.isWeekend) continue; // Skip weekends
                const r = registros.find(reg => reg.data === day.dateStr);
                // If it's completely empty (no checkins)
                if (!r || (!r.horario_entrada && !r.horario_saida)) {
                    const existing = r || {
                        funcionario_id: selectedFuncId,
                        data: day.dateStr,
                        falta: false,
                        horas_extras: 0,
                        multiplicador_extra: 1.5,
                        recebeu_vt: false,
                        observacoes: ''
                    };
                    const updated = {
                        ...existing,
                        horario_entrada: defaultTimes.entrada,
                        inicio_descanso: defaultTimes.inicio_descanso,
                        fim_descanso: defaultTimes.fim_descanso,
                        horario_saida: defaultTimes.saida,
                    };
                    updates.push(api.upsertRegistroPonto(updated));
                }
            }

            if (updates.length > 0) {
                await Promise.all(updates);
                await loadRegistros(); // refresh all
            } else {
                alert('Nenhum dia útil vazio encontrado para preencher.');
            }
        } catch (err) {
            alert('Erro ao preencher o mês em lote.');
            loadRegistros();
        } finally {
            setSavingPonto(false);
        }
    };

    // --- Helpers ---
    const calculateHours = (start, breakStart, breakEnd, end) => {
        if (!start || !end) return 0;
        
        const parseMinutes = (timeStr) => {
            if (!timeStr) return null;
            const [h, m] = timeStr.split(':').map(Number);
            return h * 60 + m;
        };

        let startMin = parseMinutes(start);
        let endMin = parseMinutes(end);
        let breakStartMin = parseMinutes(breakStart);
        let breakEndMin = parseMinutes(breakEnd);
        
        if (endMin < startMin) endMin += 24 * 60;
        
        let totalWorked = endMin - startMin;
        
        // Subtract break if present
        if (breakStartMin !== null && breakEndMin !== null) {
            if (breakEndMin < breakStartMin) breakEndMin += 24 * 60; // if break crosses midnight
            let breakDuration = breakEndMin - breakStartMin;
            if (breakDuration > 0) {
                totalWorked -= breakDuration;
            }
        }
        
        return totalWorked > 0 ? totalWorked / 60 : 0;
    };

    const formatHours = (decimalHours) => {
        if (!decimalHours) return '-';
        const h = Math.floor(decimalHours);
        const m = Math.round((decimalHours - h) * 60);
        return `${h}h ${m > 0 ? String(m).padStart(2, '0') + 'm' : ''}`;
    };

    // Generate days for selected month
    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
    const daysArray = Array.from({ length: daysInMonth }, (_, i) => {
        const day = i + 1;
        const d = new Date(selectedYear, selectedMonth - 1, day);
        return {
            dateStr: `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
            dayNum: day,
            weekDay: d.toLocaleDateString('pt-BR', { weekday: 'short' }),
            isWeekend: d.getDay() === 0 || d.getDay() === 6
        };
    });

    const selectedFunc = funcionarios.find(f => f.id === selectedFuncId);
    
    // Remuneração do funcionário selecionado
    const isFixedSalary = selectedFunc?.tipo_remuneracao === 'fixo';
    // Se fixo, base horária para H.E. pode ser calculada com divisor CLT 220 horas ou valor_hora cadastrado
    const hourlyBaseRate = isFixedSalary 
        ? ((Number(selectedFunc?.salario_mensal) || 0) / 220 || selectedFunc?.valor_hora || 0)
        : (selectedFunc?.valor_hora || 0);

    // Calculations for the month
    let totalDaysWorked = 0;
    let totalHoursWorked = 0;
    let totalExtraHours = 0;
    let extraSalaryPaid = 0;
    let totalVTPaid = 0;
    
    if (selectedFunc) {
        daysArray.forEach(d => {
            const r = registros.find(reg => reg.data === d.dateStr);
            if (r && !r.falta) {
                const hrs = calculateHours(r.horario_entrada, r.inicio_descanso, r.fim_descanso, r.horario_saida);
                if (hrs > 0) {
                    totalDaysWorked++;
                    totalHoursWorked += hrs;
                }

                // Horas extras são lançadas separadamente e somadas ao salário normal
                const extras = Number(r.horas_extras) || 0;
                if (extras > 0) {
                    totalExtraHours += extras;
                    const mult = Number(r.multiplicador_extra) || 1.5;
                    extraSalaryPaid += extras * mult * hourlyBaseRate;
                }
                
                if (r.recebeu_vt) {
                    totalVTPaid += Number(selectedFunc.valor_vt_diario) || 0;
                }
            }
        });
    }

    const valorHora = Number(selectedFunc?.valor_hora) || 0;
    const baseSalaryPaid = isFixedSalary 
        ? (Number(selectedFunc?.salario_mensal) || 0)
        : (totalHoursWorked * valorHora);
    const totalSalaryPaid = baseSalaryPaid + extraSalaryPaid;
    const totalGeralPagar = totalSalaryPaid + totalVTPaid;

    const filteredFts = funcionarios.filter(f => f.nome.toLowerCase().includes(searchFunc.toLowerCase()));

    return (
        <div className="h-full flex flex-col bg-gray-50 overflow-hidden print:h-auto print:overflow-visible print:bg-white">
            {/* Header */}
            <div className="bg-white px-6 py-4 border-b border-gray-200 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 print:hidden">
                <div>
                    <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                        <Users className="text-indigo-600" />
                        Gestão de Funcionários
                    </h1>
                    <p className="text-sm text-gray-500 mt-1">Gerencie cadastros, ponto e vales-transporte.</p>
                </div>
                
                <div className="flex bg-gray-100 p-1 rounded-lg border border-gray-200 print:hidden">
                    <button 
                        onClick={() => setActiveTab('cadastro')}
                        className={clsx("px-4 py-2 text-sm font-medium rounded-md transition-all", activeTab === 'cadastro' ? "bg-white text-indigo-700 shadow-sm" : "text-gray-600 hover:text-gray-900 hover:bg-gray-200/50")}
                    >
                        Cadastro
                    </button>
                    <button 
                        onClick={() => setActiveTab('ponto')}
                        className={clsx("px-4 py-2 text-sm font-medium rounded-md transition-all", activeTab === 'ponto' ? "bg-white text-indigo-700 shadow-sm" : "text-gray-600 hover:text-gray-900 hover:bg-gray-200/50")}
                    >
                        Controle de Ponto
                    </button>
                </div>
            </div>

            {/* Main Content Area */}
            <div className="flex-1 overflow-auto p-6 print:p-0 print:overflow-visible">
                {activeTab === 'cadastro' && (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        {/* Form Column */}
                        <div className="lg:col-span-1">
                            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 sticky top-6">
                                <h3 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2">
                                    {isEditingFunc ? <Edit2 size={18} className="text-amber-500" /> : <Plus size={18} className="text-indigo-600" />}
                                    {isEditingFunc ? 'Editar Funcionário' : 'Novo Funcionário'}
                                </h3>
                                <form onSubmit={handleSaveFuncionario} className="space-y-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Nome Completo</label>
                                        <input 
                                            type="text" 
                                            value={funcForm.nome} 
                                            onChange={e => setFuncForm({...funcForm, nome: e.target.value})}
                                            className="w-full text-sm border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500"
                                            required
                                            disabled={!canEdit}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Cargo / Função</label>
                                        <input 
                                            type="text" 
                                            value={funcForm.cargo} 
                                            onChange={e => setFuncForm({...funcForm, cargo: e.target.value})}
                                            className="w-full text-sm border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500"
                                            disabled={!canEdit}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Tipo de Remuneração</label>
                                        <div className="grid grid-cols-2 gap-2">
                                            <button 
                                                type="button"
                                                onClick={() => setFuncForm({...funcForm, tipo_remuneracao: 'fixo'})}
                                                className={clsx(
                                                    "py-2 px-3 text-xs font-semibold rounded-lg border text-center transition-all cursor-pointer",
                                                    funcForm.tipo_remuneracao === 'fixo' 
                                                        ? "bg-indigo-50 border-indigo-500 text-indigo-700 ring-1 ring-indigo-500 shadow-sm" 
                                                        : "bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100"
                                                )}
                                                disabled={!canEdit}
                                            >
                                                💼 Salário Fixo Mensal
                                            </button>
                                            <button 
                                                type="button"
                                                onClick={() => setFuncForm({...funcForm, tipo_remuneracao: 'hora'})}
                                                className={clsx(
                                                    "py-2 px-3 text-xs font-semibold rounded-lg border text-center transition-all cursor-pointer",
                                                    funcForm.tipo_remuneracao === 'hora' 
                                                        ? "bg-blue-50 border-blue-500 text-blue-700 ring-1 ring-blue-500 shadow-sm" 
                                                        : "bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100"
                                                )}
                                                disabled={!canEdit}
                                            >
                                                ⏰ Por Hora (Horista)
                                            </button>
                                        </div>
                                    </div>

                                    {funcForm.tipo_remuneracao === 'fixo' ? (
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">Salário Fixo Mensal (R$)</label>
                                            <div className="relative">
                                                <span className="absolute left-3 top-2.5 text-gray-500 text-sm">R$</span>
                                                <input 
                                                    type="number" 
                                                    step="0.01"
                                                    min="0"
                                                    value={funcForm.salario_mensal} 
                                                    onChange={e => setFuncForm({...funcForm, salario_mensal: e.target.value})}
                                                    placeholder="Ex: 1500,00"
                                                    className="w-full text-sm pl-9 border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 font-bold text-indigo-900"
                                                    disabled={!canEdit}
                                                />
                                            </div>
                                            <p className="text-[11px] text-gray-500 mt-1">Ex: Brenno com R$ 1.500,00/mês + VT. A folha com horários continua normalmente.</p>
                                        </div>
                                    ) : (
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">Valor da Hora Trabalhada (R$)</label>
                                            <div className="relative">
                                                <span className="absolute left-3 top-2.5 text-gray-500 text-sm">R$</span>
                                                <input 
                                                    type="number" 
                                                    step="0.01"
                                                    min="0"
                                                    value={funcForm.valor_hora} 
                                                    onChange={e => setFuncForm({...funcForm, valor_hora: e.target.value})}
                                                    placeholder="Ex: 20,00"
                                                    className="w-full text-sm pl-9 border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500"
                                                    disabled={!canEdit}
                                                />
                                            </div>
                                        </div>
                                    )}

                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">Valor do VT Diário (R$)</label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-2.5 text-gray-500 text-sm">R$</span>
                                            <input 
                                                type="number" 
                                                step="0.01"
                                                min="0"
                                                value={funcForm.valor_vt_diario} 
                                                onChange={e => setFuncForm({...funcForm, valor_vt_diario: e.target.value})}
                                                className="w-full text-sm pl-9 border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500"
                                                disabled={!canEdit}
                                            />
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 pt-2">
                                        <input 
                                            type="checkbox"
                                            id="ativo-chk"
                                            checked={funcForm.ativo}
                                            onChange={e => setFuncForm({...funcForm, ativo: e.target.checked})}
                                            className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                                            disabled={!canEdit}
                                        />
                                        <label htmlFor="ativo-chk" className="text-sm font-medium text-gray-700">Funcionário Ativo</label>
                                    </div>
                                    <div className="pt-4 flex gap-2">
                                        {isEditingFunc && (
                                            <button 
                                                type="button"
                                                onClick={() => { 
                                                    setIsEditingFunc(false); 
                                                    setFuncForm({ 
                                                        nome: '', 
                                                        cargo: '', 
                                                        tipo_remuneracao: 'hora', 
                                                        salario_mensal: 0, 
                                                        valor_vt_diario: 0, 
                                                        valor_hora: 0, 
                                                        ativo: true 
                                                    }); 
                                                }}
                                                className="flex-1 py-2 text-sm font-bold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                                            >
                                                Cancelar
                                            </button>
                                        )}
                                        <button 
                                            type="submit"
                                            disabled={!canEdit || isLoading}
                                            className="flex-1 py-2 text-sm font-bold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
                                        >
                                            <Save size={16} />
                                            {isEditingFunc ? 'Atualizar' : 'Salvar'}
                                        </button>
                                    </div>
                                </form>
                            </div>
                        </div>

                        {/* List Column */}
                        <div className="lg:col-span-2">
                            <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                                <div className="p-4 border-b border-gray-200 bg-gray-50 flex justify-between items-center">
                                    <h3 className="font-semibold text-gray-800">Funcionários Cadastrados</h3>
                                    <div className="relative">
                                        <Search className="absolute left-3 top-2 w-4 h-4 text-gray-400" />
                                        <input
                                            type="text"
                                            placeholder="Buscar..."
                                            value={searchFunc}
                                            onChange={e => setSearchFunc(e.target.value)}
                                            className="w-48 pl-9 pr-4 py-1.5 text-sm bg-white border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                                        />
                                    </div>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm text-left">
                                        <thead className="text-xs text-gray-500 bg-white uppercase border-b border-gray-200">
                                            <tr>
                                                <th className="px-6 py-3 font-medium">Nome</th>
                                                <th className="px-6 py-3 font-medium">Cargo</th>
                                                <th className="px-6 py-3 font-medium text-center">Remuneração</th>
                                                <th className="px-6 py-3 font-medium text-center">VT Diário</th>
                                                <th className="px-6 py-3 font-medium text-center">Status</th>
                                                <th className="px-6 py-3 font-medium text-right">Ações</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {filteredFts.length === 0 ? (
                                                <tr><td colSpan={6} className="p-6 text-center text-gray-500">Nenhum funcionário encontrado.</td></tr>
                                            ) : (
                                                filteredFts.map(f => (
                                                    <tr key={f.id} className="hover:bg-gray-50 transition-colors">
                                                        <td className="px-6 py-4 font-semibold text-gray-800">{f.nome}</td>
                                                        <td className="px-6 py-4 text-gray-600">{f.cargo || '-'}</td>
                                                        <td className="px-6 py-4 text-center font-medium">
                                                            {f.tipo_remuneracao === 'fixo' ? (
                                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                                                    Fixo: R$ {parseFloat(f.salario_mensal || 0).toFixed(2).replace('.', ',')}/mês
                                                                </span>
                                                            ) : (
                                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                                                    R$ {parseFloat(f.valor_hora || 0).toFixed(2).replace('.', ',')}/hora
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="px-6 py-4 text-center font-medium text-emerald-600">
                                                            R$ {parseFloat(f.valor_vt_diario || 0).toFixed(2).replace('.', ',')}
                                                        </td>
                                                        <td className="px-6 py-4 text-center">
                                                            <span className={clsx("px-2 py-1 text-[10px] font-bold rounded-full uppercase", f.ativo ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700")}>
                                                                {f.ativo ? 'Ativo' : 'Inativo'}
                                                            </span>
                                                        </td>
                                                        <td className="px-6 py-4 text-right">
                                                            <div className="flex items-center justify-end gap-2">
                                                                <button onClick={() => toggleFuncAtivo(f)} className={clsx("p-1.5 rounded transition-colors", f.ativo ? "text-red-600 hover:bg-red-50" : "text-green-600 hover:bg-green-50")} title={f.ativo ? "Desativar" : "Ativar"} disabled={!canEdit}>
                                                                    {f.ativo ? <X size={16} /> : <Check size={16} />}
                                                                </button>
                                                                <button onClick={() => handleEditFuncClick(f)} className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded transition-colors" title="Editar" disabled={!canEdit}>
                                                                    <Edit2 size={16} />
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'ponto' && (
                    <div className="space-y-6 w-full print:max-w-none print:m-0 print:space-y-0">
                        
                        {/* Ponto Top Controls */}
                        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex flex-col sm:flex-row items-center justify-between gap-4 print:hidden">
                            <div className="flex items-center gap-4 w-full sm:w-auto">
                                <div className="flex-1 sm:w-64">
                                    <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">Funcionário</label>
                                    <select
                                        value={selectedFuncId}
                                        onChange={e => setSelectedFuncId(e.target.value)}
                                        className="w-full text-sm font-medium text-gray-800 border border-gray-200 rounded-lg p-2 focus:ring-2 focus:ring-indigo-500 outline-none"
                                    >
                                        <option value="" disabled>Selecione um funcionário</option>
                                        {funcionarios.filter(f => f.ativo).map(f => (
                                            <option key={f.id} value={f.id}>{f.nome}</option>
                                        ))}
                                        {funcionarios.filter(f => !f.ativo).length > 0 && (
                                            <optgroup label="Inativos">
                                                {funcionarios.filter(f => !f.ativo).map(f => (
                                                    <option key={f.id} value={f.id}>{f.nome} (Inativo)</option>
                                                ))}
                                            </optgroup>
                                        )}
                                    </select>
                                </div>
                            </div>
                            
                            <div className="flex items-center gap-2">
                                <div className="flex-1 sm:w-32">
                                    <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">Mês</label>
                                    <select
                                        value={selectedMonth}
                                        onChange={e => setSelectedMonth(Number(e.target.value))}
                                        className="w-full text-sm border border-gray-200 rounded-lg p-2 focus:ring-2 focus:ring-indigo-500 outline-none"
                                    >
                                        {Array.from({length: 12}, (_, i) => i + 1).map(m => (
                                            <option key={m} value={m}>{new Date(2000, m-1).toLocaleString('pt-BR', { month: 'long' }).toUpperCase()}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="flex-1 sm:w-24">
                                    <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">Ano</label>
                                    <select
                                        value={selectedYear}
                                        onChange={e => setSelectedYear(Number(e.target.value))}
                                        className="w-full text-sm border border-gray-200 rounded-lg p-2 focus:ring-2 focus:ring-indigo-500 outline-none"
                                    >
                                        {[2024, 2025, 2026, 2027].map(y => (
                                            <option key={y} value={y}>{y}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                            
                            {selectedFuncId ? (
                                <div className="flex items-center gap-2 flex-wrap">
                                    <button 
                                        type="button"
                                        onClick={() => handlePrint({ blank: false, noName: false })}
                                        className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 font-medium text-xs sm:text-sm transition-colors shadow-sm cursor-pointer"
                                        title="Imprime a folha deste mês com todos os horários e cálculos já salvos no sistema"
                                    >
                                        <Printer size={16} />
                                        <span>Imprimir Preenchida</span>
                                    </button>
                                    <button 
                                        type="button"
                                        onClick={() => handlePrint({ blank: true, noName: false })}
                                        className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-50 rounded-lg font-medium text-xs sm:text-sm transition-colors shadow-sm cursor-pointer"
                                        title={`Imprime a folha deste mês em branco com os dados de ${selectedFunc?.nome || 'colaborador'} para preenchimento manual`}
                                    >
                                        <FileText size={16} />
                                        <span>Folha em Branco</span>
                                    </button>
                                    <button 
                                        type="button"
                                        onClick={() => handlePrint({ blank: true, noName: true })}
                                        className="flex items-center gap-1 px-2.5 py-2 bg-gray-50 border border-gray-300 text-gray-600 hover:bg-gray-100 rounded-lg font-medium text-xs transition-colors cursor-pointer"
                                        title="Imprime a folha de ponto deste mês em branco avulsa (sem nome de funcionário)"
                                    >
                                        <span>(Sem Nome)</span>
                                    </button>
                                </div>
                            ) : (
                                <button 
                                    type="button"
                                    onClick={() => handlePrint({ blank: true, noName: true })}
                                    className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg font-medium text-xs sm:text-sm transition-colors shadow-sm cursor-pointer"
                                    title="Imprime folha de ponto em branco avulsa para preenchimento manual"
                                >
                                    <FileText size={16} />
                                    <span>Imprimir Folha em Branco Avulsa</span>
                                </button>
                            )}
                        </div>

                        {selectedFuncId ? (
                            <>
                                {/* Bloco de Preenchimento Rápido */}
                                <div className="bg-gradient-to-r from-indigo-50 to-blue-50 p-4 rounded-xl border border-indigo-100 shadow-sm print:hidden">
                                    <div className="flex flex-col md:flex-row items-center justify-between gap-4 mb-3">
                                        <div>
                                            <h3 className="text-sm font-bold text-indigo-900 flex items-center gap-1.5">
                                                <Zap size={16} className="text-indigo-600" />
                                                Preenchimento Rápido
                                            </h3>
                                            <p className="text-xs text-indigo-700/70 mt-0.5">Defina o horário padrão abaixo e use o raio ⚡ na tabela para preencher os dias mais rápido.</p>
                                        </div>
                                        {canEdit && (
                                            <button 
                                                onClick={handleFillMonth}
                                                disabled={savingPonto}
                                                className="px-3 py-1.5 bg-white border border-indigo-200 text-indigo-700 rounded shadow-sm text-xs font-bold hover:bg-indigo-50 transition-colors flex items-center gap-1.5"
                                            >
                                                <CalendarDays size={14} />
                                                Preencher Dias Vazios do Mês
                                            </button>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap items-end gap-3">
                                        <div className="flex-1 min-w-[100px]">
                                            <label className="block text-[10px] font-bold text-indigo-800 uppercase mb-1">Entrada</label>
                                            <input type="time" value={defaultTimes.entrada} onChange={e => setDefaultTimes(prev => ({...prev, entrada: e.target.value}))} className="w-full p-1.5 text-sm font-mono border border-indigo-200 rounded text-indigo-900 bg-white focus:ring-2 focus:ring-indigo-400 outline-none" />
                                        </div>
                                        <div className="flex-1 min-w-[100px]">
                                            <label className="block text-[10px] font-bold text-orange-800 uppercase mb-1">Saída (Pausa)</label>
                                            <input type="time" value={defaultTimes.inicio_descanso} onChange={e => setDefaultTimes(prev => ({...prev, inicio_descanso: e.target.value}))} className="w-full p-1.5 text-sm font-mono border border-orange-200 rounded text-orange-900 bg-white focus:ring-2 focus:ring-orange-400 outline-none" />
                                        </div>
                                        <div className="flex-1 min-w-[100px]">
                                            <label className="block text-[10px] font-bold text-orange-800 uppercase mb-1">Retorno</label>
                                            <input type="time" value={defaultTimes.fim_descanso} onChange={e => setDefaultTimes(prev => ({...prev, fim_descanso: e.target.value}))} className="w-full p-1.5 text-sm font-mono border border-orange-200 rounded text-orange-900 bg-white focus:ring-2 focus:ring-orange-400 outline-none" />
                                        </div>
                                        <div className="flex-1 min-w-[100px]">
                                            <label className="block text-[10px] font-bold text-indigo-800 uppercase mb-1">Saída</label>
                                            <input type="time" value={defaultTimes.saida} onChange={e => setDefaultTimes(prev => ({...prev, saida: e.target.value}))} className="w-full p-1.5 text-sm font-mono border border-indigo-200 rounded text-indigo-900 bg-white focus:ring-2 focus:ring-indigo-400 outline-none" />
                                        </div>
                                    </div>
                                </div>

                                {/* Resumo Financeiro */}
                                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 print:hidden">
                                    <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-blue-600 shrink-0">
                                            <CalendarDays size={20} />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-xs font-medium text-gray-500 truncate">Dias Trabalhados</p>
                                            <p className="text-xl font-bold text-gray-800">{totalDaysWorked}</p>
                                        </div>
                                    </div>
                                    <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-full bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0">
                                            <Clock size={20} />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-xs font-medium text-gray-500 truncate">Horas Acumuladas</p>
                                            <p className="text-xl font-bold text-gray-800">{formatHours(totalHoursWorked)}</p>
                                            {totalExtraHours > 0 && (
                                                <p className="text-[10px] font-semibold text-purple-600">+{formatHours(totalExtraHours)} extras</p>
                                            )}
                                        </div>
                                    </div>
                                    <div className="bg-white p-4 rounded-xl border border-blue-200 shadow-sm flex items-center gap-3 relative overflow-hidden">
                                        <div className="absolute right-0 top-0 w-24 h-24 bg-blue-50 rounded-full -mr-12 -mt-12 z-0"></div>
                                        <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 z-10 shrink-0">
                                            <span className="font-bold text-base">R$</span>
                                        </div>
                                        <div className="z-10 min-w-0">
                                            <div className="flex items-center gap-1">
                                                <p className="text-xs font-medium text-blue-800 truncate">
                                                    {isFixedSalary ? 'Salário Fixo' : 'Salário (Normal)'}
                                                </p>
                                                {isFixedSalary && (
                                                    <span className="px-1 py-0.5 text-[8px] font-bold rounded uppercase bg-indigo-100 text-indigo-700">
                                                        Fixo
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-lg xl:text-xl font-bold text-blue-700 whitespace-nowrap">R$ {baseSalaryPaid.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                                        </div>
                                    </div>
                                    <div className="bg-white p-4 rounded-xl border border-purple-200 shadow-sm flex items-center gap-3 relative overflow-hidden">
                                        <div className="absolute right-0 top-0 w-24 h-24 bg-purple-50 rounded-full -mr-12 -mt-12 z-0"></div>
                                        <div className="w-10 h-10 rounded-full bg-purple-100 flex items-center justify-center text-purple-600 z-10 shrink-0">
                                            <Plus size={20} />
                                        </div>
                                        <div className="z-10 min-w-0">
                                            <p className="text-xs font-medium text-purple-800 truncate">Total H. Extras</p>
                                            <p className="text-lg xl:text-xl font-bold text-purple-700 whitespace-nowrap">R$ {extraSalaryPaid.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                                        </div>
                                    </div>
                                    <div className="bg-white p-4 rounded-xl border border-emerald-200 shadow-sm flex items-center gap-3 relative overflow-hidden">
                                        <div className="absolute right-0 top-0 w-24 h-24 bg-emerald-50 rounded-full -mr-12 -mt-12 z-0"></div>
                                        <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600 z-10 shrink-0">
                                            <Bus size={20} />
                                        </div>
                                        <div className="z-10 min-w-0">
                                            <p className="text-xs font-medium text-emerald-800 truncate">Total VT (Mês)</p>
                                            <p className="text-lg xl:text-xl font-bold text-emerald-700 whitespace-nowrap">R$ {totalVTPaid.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                                        </div>
                                    </div>
                                    <div className="bg-indigo-600 p-4 rounded-xl border border-indigo-700 shadow-md flex items-center gap-3 relative overflow-hidden text-white">
                                        <div className="absolute right-0 top-0 w-24 h-24 bg-white/10 rounded-full -mr-12 -mt-12 z-0"></div>
                                        <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center text-white z-10 shrink-0">
                                            <span className="font-black text-base">R$</span>
                                        </div>
                                        <div className="z-10 min-w-0">
                                            <p className="text-xs font-semibold text-indigo-100 truncate">Total Geral</p>
                                            <p className="text-lg xl:text-xl font-black text-white whitespace-nowrap">R$ {totalGeralPagar.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                                            <p className="text-[10px] text-indigo-200 truncate">Salário + Extras + VT</p>
                                        </div>
                                    </div>
                                </div>

                                {/* Grade de Ponto */}
                                <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden print:hidden">
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-sm text-left">
                                            <thead className="text-[11px] text-gray-500 bg-gray-50 uppercase border-b border-gray-200">
                                                <tr>
                                                    <th className="px-2 py-3 font-semibold text-center w-8 print:hidden"></th>
                                                    <th className="px-4 py-3 font-semibold text-center w-20">Data</th>
                                                    <th className="px-4 py-3 font-semibold w-24">Dia</th>
                                                    <th className="px-2 py-3 font-semibold text-center w-12 text-red-600">Falta?</th>
                                                    <th className="px-4 py-3 font-semibold text-center w-28">Entrada</th>
                                                    <th className="px-4 py-3 font-semibold text-center w-28">Saída (Pausa)</th>
                                                    <th className="px-4 py-3 font-semibold text-center w-28">Retorno</th>
                                                    <th className="px-4 py-3 font-semibold text-center w-28">Saída</th>
                                                    <th className="px-4 py-3 font-semibold text-center w-24">Total H.</th>
                                                    <th className="px-2 py-3 font-semibold text-center w-20 text-purple-600">H. Extra</th>
                                                    <th className="px-2 py-3 font-semibold text-center w-20 text-purple-600">Add.</th>
                                                    <th className="px-4 py-3 font-semibold text-center w-24">Recebeu VT?</th>
                                                    <th className="px-4 py-3 font-semibold">Observações</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100">
                                                {daysArray.map((day) => {
                                                    const reg = registros.find(r => r.data === day.dateStr) || {};
                                                    const hrs = calculateHours(reg.horario_entrada, reg.inicio_descanso, reg.fim_descanso, reg.horario_saida);
                                                    
                                                    return (
                                                        <tr key={day.dateStr} className={clsx("hover:bg-slate-50 transition-colors", day.isWeekend && "bg-gray-50/50", reg.falta && "bg-red-50/30 opacity-75")}>
                                                            <td className="px-2 py-2 text-center border-r border-gray-100 print:hidden">
                                                                <button 
                                                                    onClick={() => handleFillDay(day.dateStr)}
                                                                    disabled={!canEdit || savingPonto || reg.falta}
                                                                    className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors disabled:opacity-30"
                                                                    title="Preencher com o horário padrão"
                                                                >
                                                                    <Zap size={14} className={clsx((reg.horario_entrada && reg.horario_saida) && "text-indigo-400")} />
                                                                </button>
                                                            </td>
                                                            <td className="px-4 py-2 text-center font-mono font-medium text-gray-700 border-r border-gray-100">
                                                                {String(day.dayNum).padStart(2, '0')}/{String(selectedMonth).padStart(2, '0')}
                                                            </td>
                                                            <td className={clsx("px-4 py-2 text-xs font-semibold uppercase tracking-wider", day.isWeekend ? "text-amber-600" : "text-gray-500", reg.falta && "text-red-600")}>
                                                                {day.weekDay}
                                                            </td>
                                                            <td className="px-2 py-2 text-center bg-red-50/30 border-x border-red-100">
                                                                <input 
                                                                    type="checkbox"
                                                                    checked={reg.falta || false}
                                                                    onChange={e => handlePontoChange(day.dateStr, 'falta', e.target.checked)}
                                                                    className="w-4 h-4 text-red-600 border-gray-300 rounded focus:ring-red-500 cursor-pointer"
                                                                    disabled={!canEdit}
                                                                    title="Marcar Falta"
                                                                />
                                                            </td>
                                                            <td className="px-2 py-2">
                                                                <input 
                                                                    type="time" 
                                                                    value={reg.horario_entrada || ''}
                                                                    onChange={e => handlePontoChange(day.dateStr, 'horario_entrada', e.target.value)}
                                                                    className="w-full p-1 text-center border border-gray-200 rounded focus:ring-2 focus:ring-indigo-500 outline-none text-xs font-mono text-indigo-900 bg-indigo-50/30 disabled:opacity-50"
                                                                    disabled={!canEdit || reg.falta}
                                                                />
                                                            </td>
                                                            <td className="px-2 py-2">
                                                                <input 
                                                                    type="time" 
                                                                    value={reg.inicio_descanso || ''}
                                                                    onChange={e => handlePontoChange(day.dateStr, 'inicio_descanso', e.target.value)}
                                                                    className="w-full p-1 text-center border border-gray-200 rounded focus:ring-2 focus:ring-orange-500 outline-none text-xs font-mono text-orange-900 bg-orange-50/30 disabled:opacity-50"
                                                                    disabled={!canEdit || reg.falta}
                                                                />
                                                            </td>
                                                            <td className="px-2 py-2">
                                                                <input 
                                                                    type="time" 
                                                                    value={reg.fim_descanso || ''}
                                                                    onChange={e => handlePontoChange(day.dateStr, 'fim_descanso', e.target.value)}
                                                                    className="w-full p-1 text-center border border-gray-200 rounded focus:ring-2 focus:ring-orange-500 outline-none text-xs font-mono text-orange-900 bg-orange-50/30 disabled:opacity-50"
                                                                    disabled={!canEdit || reg.falta}
                                                                />
                                                            </td>
                                                            <td className="px-2 py-2">
                                                                <input 
                                                                    type="time" 
                                                                    value={reg.horario_saida || ''}
                                                                    onChange={e => handlePontoChange(day.dateStr, 'horario_saida', e.target.value)}
                                                                    className="w-full p-1 text-center border border-gray-200 rounded focus:ring-2 focus:ring-indigo-500 outline-none text-xs font-mono text-indigo-900 bg-indigo-50/30 disabled:opacity-50"
                                                                    disabled={!canEdit || reg.falta}
                                                                />
                                                            </td>
                                                            <td className="px-4 py-2 text-center">
                                                                <span className={clsx("font-bold px-2 py-1 rounded text-xs", reg.falta ? "bg-red-100 text-red-700" : "bg-gray-100 text-gray-700")}>
                                                                    {reg.falta ? 'FALTA' : formatHours(hrs)}
                                                                </span>
                                                            </td>
                                                            <td className="px-2 py-2 bg-purple-50/30 border-l border-purple-100">
                                                                <input 
                                                                    type="number" step="0.5" min="0"
                                                                    value={reg.horas_extras || ''}
                                                                    onChange={e => handlePontoChange(day.dateStr, 'horas_extras', e.target.value)}
                                                                    className="w-full p-1 text-center border border-gray-200 rounded focus:ring-2 focus:ring-purple-500 outline-none text-xs font-mono text-purple-900 disabled:opacity-50"
                                                                    disabled={!canEdit || reg.falta}
                                                                    placeholder="0"
                                                                />
                                                            </td>
                                                            <td className="px-2 py-2 bg-purple-50/30 border-r border-purple-100">
                                                                <select
                                                                    value={reg.multiplicador_extra || '1.5'}
                                                                    onChange={e => handlePontoChange(day.dateStr, 'multiplicador_extra', e.target.value)}
                                                                    className="w-full p-1 text-center border border-gray-200 rounded focus:ring-2 focus:ring-purple-500 outline-none text-[10px] font-bold text-purple-900 disabled:opacity-50"
                                                                    disabled={!canEdit || reg.falta}
                                                                >
                                                                    <option value="1.5">50%</option>
                                                                    <option value="2.0">100%</option>
                                                                </select>
                                                            </td>
                                                            <td className="px-4 py-2 text-center">
                                                                <label className="flex items-center justify-center gap-2 cursor-pointer">
                                                                    <input 
                                                                        type="checkbox"
                                                                        checked={reg.recebeu_vt || false}
                                                                        onChange={e => handlePontoChange(day.dateStr, 'recebeu_vt', e.target.checked)}
                                                                        className="w-4 h-4 text-emerald-600 border-gray-300 rounded focus:ring-emerald-500"
                                                                        disabled={!canEdit}
                                                                    />
                                                                    <span className="text-xs font-medium text-gray-600">Sim</span>
                                                                </label>
                                                            </td>
                                                            <td className="px-4 py-2">
                                                                <input 
                                                                    type="text" 
                                                                    placeholder="Adicionar nota..."
                                                                    value={reg.observacoes || ''}
                                                                    onChange={e => handlePontoChange(day.dateStr, 'observacoes', e.target.value)}
                                                                    className="w-full p-1 text-xs border border-gray-200 rounded focus:ring-2 focus:ring-indigo-500 outline-none bg-transparent"
                                                                    disabled={!canEdit}
                                                                />
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>

                                {/* Printable Area - Visible only on Print */}
                                <div className="hidden print:block font-sans text-gray-900 bg-white" style={{ pageBreakInside: 'avoid' }}>
                                    <div className="text-center mb-2 pb-1 border-b border-gray-300">
                                        <h1 className="text-lg font-black uppercase tracking-wider text-gray-900">
                                            LUME — CONTROLE DE PONTO INDIVIDUAL
                                        </h1>
                                        <p className="text-xs font-bold text-gray-600 uppercase">
                                            MÊS DE REFERÊNCIA: {new Date(selectedYear, selectedMonth - 1).toLocaleString('pt-BR', { month: 'long' }).toUpperCase()} DE {selectedYear}
                                        </p>
                                    </div>

                                    <div className="mb-2 grid grid-cols-3 gap-2 border border-gray-400 p-2 rounded bg-gray-50 text-[10px]">
                                        <div>
                                            <span className="font-bold text-gray-500 uppercase block text-[9px]">Funcionário(a):</span>
                                            <span className="text-xs font-bold text-gray-900">
                                                {printConfig.noName ? '________________________________________' : (selectedFunc?.nome || '________________________________________')}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="font-bold text-gray-500 uppercase block text-[9px]">Cargo / Função:</span>
                                            <span className="text-xs font-semibold text-gray-900">
                                                {printConfig.noName ? '____________________' : (selectedFunc?.cargo || 'Geral')}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="font-bold text-gray-500 uppercase block text-[9px]">Horário Padrão / Contratual:</span>
                                            <span className="text-xs font-mono font-medium text-gray-800">
                                                {defaultTimes.entrada} às {defaultTimes.inicio_descanso} • {defaultTimes.fim_descanso} às {defaultTimes.saida}
                                            </span>
                                        </div>
                                    </div>

                                    <table className="w-full border-collapse border border-gray-400 text-[10px] mb-2">
                                        <thead>
                                            <tr className="bg-gray-100 font-bold uppercase text-[9px]">
                                                <th className="border border-gray-400 px-1 py-1 w-12 text-center">Data</th>
                                                <th className="border border-gray-400 px-1 py-1 w-12 text-center">Dia</th>
                                                <th className="border border-gray-400 px-1 py-1 text-center w-20">Entrada</th>
                                                <th className="border border-gray-400 px-1 py-1 text-center w-20">Intervalo (Saída)</th>
                                                <th className="border border-gray-400 px-1 py-1 text-center w-20">Intervalo (Retorno)</th>
                                                <th className="border border-gray-400 px-1 py-1 text-center w-20">Saída</th>
                                                <th className="border border-gray-400 px-1 py-1 text-center w-14">Total H.</th>
                                                <th className="border border-gray-400 px-1 py-1 text-center w-16">H. Extra</th>
                                                <th className="border border-gray-400 px-1 py-1 text-left">Observações / Motivo</th>
                                                <th className="border border-gray-400 px-1 py-1 w-20 text-center">Rubrica</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {daysArray.map((day) => {
                                                const reg = !printConfig.blank ? (registros.find(r => r.data === day.dateStr) || {}) : {};
                                                const hrs = !printConfig.blank ? calculateHours(reg.horario_entrada, reg.inicio_descanso, reg.fim_descanso, reg.horario_saida) : 0;
                                                
                                                return (
                                                    <tr 
                                                        key={day.dateStr} 
                                                        className={clsx(day.isWeekend ? (printConfig.blank ? "bg-gray-100/70" : "bg-gray-50") : "")}
                                                        style={{ height: printConfig.blank ? '21px' : 'auto' }}
                                                    >
                                                        <td className="border border-gray-400 px-1 py-0.5 text-center font-mono font-bold">
                                                            {String(day.dayNum).padStart(2, '0')}/{String(selectedMonth).padStart(2, '0')}
                                                        </td>
                                                        <td className={clsx(
                                                            "border border-gray-400 px-1 py-0.5 text-[9px] uppercase text-center",
                                                            day.isWeekend ? "font-bold text-gray-700" : "font-medium text-gray-600"
                                                        )}>
                                                            {day.weekDay}
                                                        </td>
                                                        <td className="border border-gray-400 px-1 py-0.5 text-center font-mono text-[11px]">
                                                            {printConfig.blank ? '' : (reg.horario_entrada || '')}
                                                        </td>
                                                        <td className="border border-gray-400 px-1 py-0.5 text-center font-mono text-[11px] text-gray-600">
                                                            {printConfig.blank ? '' : (reg.inicio_descanso || '')}
                                                        </td>
                                                        <td className="border border-gray-400 px-1 py-0.5 text-center font-mono text-[11px] text-gray-600">
                                                            {printConfig.blank ? '' : (reg.fim_descanso || '')}
                                                        </td>
                                                        <td className="border border-gray-400 px-1 py-0.5 text-center font-mono text-[11px]">
                                                            {printConfig.blank ? '' : (reg.horario_saida || '')}
                                                        </td>
                                                        <td className="border border-gray-400 px-1 py-0.5 text-center font-bold text-[10px]">
                                                            {printConfig.blank ? '' : (reg.falta ? <span className="text-gray-500">FALTA</span> : formatHours(hrs))}
                                                        </td>
                                                        <td className="border border-gray-400 px-1 py-0.5 text-center font-bold text-[9.5px] text-gray-800">
                                                            {printConfig.blank ? '' : (() => {
                                                                const ext = Number(reg.horas_extras) || 0;
                                                                if (ext <= 0 || reg.falta) return '-';
                                                                const pct = (Number(reg.multiplicador_extra) || 1.5) === 2 ? '100%' : '50%';
                                                                return `${formatHours(ext)} (${pct})`;
                                                            })()}
                                                        </td>
                                                        <td className="border border-gray-400 px-1.5 py-0.5 text-[9px]">
                                                            {printConfig.blank 
                                                                ? (day.isWeekend ? <span className="text-gray-400 italic">Fim de Semana / DSR</span> : '') 
                                                                : (reg.observacoes || '')
                                                            }
                                                        </td>
                                                        <td className="border border-gray-400 px-1 py-0.5"></td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                        <tfoot>
                                            <tr className="bg-gray-100 font-bold text-[10px]">
                                                <td colSpan={6} className="border border-gray-400 px-2 py-1 text-right uppercase">TOTAL HORAS DO MÊS:</td>
                                                <td className="border border-gray-400 px-1 py-1 text-center font-bold">
                                                    {printConfig.blank ? '___h___m' : formatHours(totalHoursWorked)}
                                                </td>
                                                <td className="border border-gray-400 px-1 py-1 text-center font-bold">
                                                    {printConfig.blank ? '___h___m' : (totalExtraHours > 0 ? formatHours(totalExtraHours) : '0h')}
                                                </td>
                                                <td colSpan={2} className="border border-gray-400 px-1.5 py-1 text-[9px] text-gray-700 font-semibold">
                                                    {printConfig.blank
                                                        ? 'Espaço reservado para apuração final'
                                                        : `Total Geral: ${formatHours(totalHoursWorked + totalExtraHours)} (${totalDaysWorked} dias)`}
                                                </td>
                                            </tr>
                                        </tfoot>
                                    </table>

                                    {/* Resumo Financeiro e de Horas na Folha de Impressão */}
                                    {!printConfig.blank && (
                                        <div className="mb-2 border border-gray-400 rounded bg-gray-50 p-2 text-[10px]">
                                            <div className="font-bold uppercase text-[9px] text-gray-600 border-b border-gray-300 pb-1 mb-1.5 flex justify-between">
                                                <span>Resumo de Horas e Valores — Apuração Mensal</span>
                                                {!isFixedSalary && valorHora > 0 && (
                                                    <span>Valor/Hora Base: R$ {valorHora.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                )}
                                            </div>
                                            <div className="grid grid-cols-6 gap-2 text-center">
                                                <div className="border border-gray-300 rounded bg-white px-1.5 py-1">
                                                    <span className="block text-[8px] uppercase text-gray-500 font-bold">Horas Normais</span>
                                                    <span className="font-bold text-gray-900 text-[11px]">{formatHours(totalHoursWorked)}</span>
                                                </div>
                                                <div className="border border-gray-300 rounded bg-white px-1.5 py-1">
                                                    <span className="block text-[8px] uppercase text-gray-500 font-bold">Horas Extras</span>
                                                    <span className="font-bold text-gray-900 text-[11px]">{totalExtraHours > 0 ? formatHours(totalExtraHours) : '0h'}</span>
                                                </div>
                                                <div className="border border-gray-300 rounded bg-white px-1.5 py-1">
                                                    <span className="block text-[8px] uppercase text-gray-500 font-bold">{isFixedSalary ? 'Salário Fixo' : 'Salário Normal'}</span>
                                                    <span className="font-bold text-gray-900 text-[11px]">R$ {baseSalaryPaid.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                </div>
                                                <div className="border border-gray-300 rounded bg-white px-1.5 py-1">
                                                    <span className="block text-[8px] uppercase text-gray-500 font-bold">Valor H. Extras</span>
                                                    <span className="font-bold text-gray-900 text-[11px]">R$ {extraSalaryPaid.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                </div>
                                                <div className="border border-gray-300 rounded bg-white px-1.5 py-1">
                                                    <span className="block text-[8px] uppercase text-gray-500 font-bold">Total VT (Mês)</span>
                                                    <span className="font-bold text-gray-900 text-[11px]">R$ {totalVTPaid.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                </div>
                                                <div className="border-2 border-gray-800 rounded bg-gray-100 px-1.5 py-1">
                                                    <span className="block text-[8px] uppercase text-gray-700 font-extrabold">Total a Receber</span>
                                                    <span className="font-black text-gray-900 text-[11px]">R$ {totalGeralPagar.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    <div className="text-[9px] text-gray-600 italic mb-3 px-2">
                                        "Reconheço a exatidão das anotações constantes neste documento, as quais refletem fielmente a minha jornada de trabalho no período."
                                    </div>

                                    <div className="flex justify-between gap-12 px-8 pt-2">
                                        <div className="flex-1 text-center">
                                            <div className="border-t border-gray-800 pt-1 font-bold uppercase text-[10px]">
                                                Assinatura do Funcionário
                                            </div>
                                            <div className="text-[9px] text-gray-600 mt-0.5">
                                                {printConfig.noName ? 'Colaborador' : (selectedFunc?.nome || 'Colaborador')}
                                            </div>
                                        </div>
                                        <div className="flex-1 text-center">
                                            <div className="border-t border-gray-800 pt-1 font-bold uppercase text-[10px]">
                                                Assinatura do Empregador
                                            </div>
                                            <div className="text-[9px] text-gray-600 mt-0.5">Lume Comunicação Visual / Gerência</div>
                                        </div>
                                    </div>
                                    
                                    <div className="mt-4 text-center text-[9px] text-gray-400">
                                        Folha de Ponto gerada em {new Date().toLocaleDateString('pt-BR')} às {new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                    </div>
                                </div>
                            </>
                        ) : (
                            <div className="bg-white p-12 rounded-xl border border-gray-200 shadow-sm text-center">
                                <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400">
                                    <Users size={32} />
                                </div>
                                <h3 className="text-lg font-medium text-gray-900 mb-1">Nenhum funcionário selecionado</h3>
                                <p className="text-gray-500 text-sm">Selecione um funcionário acima para visualizar e editar o controle de ponto mensal.</p>
                            </div>
                        )}
                    </div>
                )}
            </div>
            
            {/* Saving indicator */}
            {savingPonto && (
                <div className="fixed bottom-4 right-4 bg-gray-800 text-white text-xs px-3 py-2 rounded-lg shadow-lg flex items-center gap-2 animate-pulse z-50">
                    <span className="w-2 h-2 bg-indigo-400 rounded-full"></span>
                    Salvando ponto...
                </div>
            )}
        </div>
    );
}

export default Funcionarios;
