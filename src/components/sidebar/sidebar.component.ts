import { ChangeDetectionStrategy, Component, input, output, inject } from '@angular/core';
import { User } from '../../models/user.model';
import { AuthService } from '../../services/auth.service';
import { ThemeService } from '../../services/theme.service';

@Component({
  selector: 'app-sidebar',
  templateUrl: './sidebar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true
})
export class SidebarComponent {
  authService = inject(AuthService);
  themeService = inject(ThemeService);
  
  currentUser = input.required<User | null>();
  currentView = input.required<string>();
  isExpanded = input.required<boolean>();
  isPinned = input.required<boolean>();
  
  navigate = output<string>();
  logout = output();
  togglePin = output();

  onNavigate(view: string) {
    this.navigate.emit(view);
  }

  onLogout() {
    this.logout.emit();
  }
}
