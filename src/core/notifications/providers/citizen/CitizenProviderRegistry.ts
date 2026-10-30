import { ICitizenChannelProvider } from './ICitizenChannelProvider'
import { CitizenNotificationChannel } from '@/domain/interfaces/ICitizenNotificationService'
import { ConsoleSmsProvider } from './ConsoleSmsProvider'
import { MockWhatsAppProvider } from './MockWhatsAppProvider'
import { ConsoleEmailProvider } from './ConsoleEmailProvider'

export class CitizenProviderRegistry {
  private providers = new Map<CitizenNotificationChannel, ICitizenChannelProvider>()

  constructor() {
    this.registerDefaults()
  }

  public registerDefaults(): void {
    this.providers.set('SMS', new ConsoleSmsProvider())
    this.providers.set('WHATSAPP', new MockWhatsAppProvider())
    this.providers.set('EMAIL', new ConsoleEmailProvider())
  }

  public registerProvider(provider: ICitizenChannelProvider): void {
    this.providers.set(provider.channel, provider)
  }

  public getProvider(channel: CitizenNotificationChannel): ICitizenChannelProvider | undefined {
    return this.providers.get(channel)
  }

  public reset(): void {
    this.providers.clear()
    this.registerDefaults()
  }
}

export const citizenProviderRegistry = new CitizenProviderRegistry()
